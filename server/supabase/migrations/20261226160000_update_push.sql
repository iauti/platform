-- Update reminders by push (spec §13).
--
-- Owners (and platform admins) remind installs on an outdated version to update. The database
-- picks the audience, keeps the one-reminder-per-week ledger and the plan gate; the `push` edge
-- function (packages/push) holds the provider credentials' encryption key and talks to the
-- providers. Nothing here stores or logs message text outside ops.push_sends.message, and push
-- tokens never leave ops.installs except to the edge function (service role).
--
--  1. ops.version_cmp: spec §4 in SQL (checked against spec/conformance/versions.json).
--  2. ops.push_token_type and ops.installs.push_token_type (spec §13.1). check_in stores it.
--  3. ops.plan_cloud_push mirrors PLANS[plan].limits.cloudPush (packages/billing, checked by
--     sql-mirror.test.ts): Pro adds IAUTI Cloud delivery (APNs, FCM, Expo), automatic reminders
--     and delivery stats. Every plan may send by hand through its own webhook or OneSignal.
--  4. ops.push_providers: one row per project and provider. `secret` is AES-GCM ciphertext made
--     by the edge function (key PUSH_SECRETS_KEY, never in the database); `summary` is what the
--     dashboard may show (key id, team id, bundle id, app id, webhook host). Service role only:
--     members never read a credential back, owners see the summary through push_overview.
--  5. ops.push_settings: automatic reminders (Pro), owners read, written by push_save_settings.
--  6. ops.push_sends (one per send, idempotency key per project), ops.push_deliveries (one per
--     install and send) and ops.push_cooldowns (the ledger: last reminder per install). A claim
--     takes an install's cooldown row with INSERT … ON CONFLICT DO UPDATE … WHERE older than 7
--     days, so two sends racing for the same install cannot both get it. A failed delivery puts
--     the previous value back.
--  7. The audience: one platform, a known token type, seen in the last 90 days, not on an exempt
--     version, and outdated (outcome recommended / required — `required` includes `block` — or a
--     version below X, X not above the platform's latest).
--  8. Dashboard functions (owners only, PT403 otherwise): push_overview, push_audience_count,
--     push_save_settings, push_remove_provider. Owners read their sends (plan history window).
--  9. ops_api functions for the edge function (service role): save a provider, read the
--     secrets, create a send, claim recipients, record results (410 / UNREGISTERED clear the
--     token), finish, and the automatic candidates.
-- 10. ops.trigger_job(path) + a pg_cron job `push-reminders` daily at 09:00 UTC that POSTs to
--     /push/auto with the same Vault secrets as usage alerts (platform_functions_url,
--     jobs_cron_secret). Skipped where pg_cron or pg_net are missing.

-- ── 1. versions ─────────────────────────────────────────────────────────────────────────

-- -1, 0 or 1, as compareVersions in sdks/js-core (spec §4): leading v ignored, core split on the
-- first '-', missing or non-numeric parts are 0, a pre-release sorts below its release, two
-- pre-releases compare as plain strings (byte order).
create or replace function ops.version_cmp(p_a text, p_b text)
returns integer language plpgsql immutable set search_path = '' as $$
declare
  a text := regexp_replace(trim(coalesce(p_a, '')), '^[vV]', '');
  b text := regexp_replace(trim(coalesce(p_b, '')), '^[vV]', '');
  ca text[]; cb text[]; pa text; pb text; n integer; x numeric; y numeric;
begin
  ca := string_to_array(split_part(a, '-', 1), '.');
  cb := string_to_array(split_part(b, '-', 1), '.');
  pa := case when position('-' in a) > 0 then substr(a, position('-' in a) + 1) end;
  pb := case when position('-' in b) > 0 then substr(b, position('-' in b) + 1) end;
  n := greatest(coalesce(array_length(ca, 1), 0), coalesce(array_length(cb, 1), 0));
  for i in 1..n loop
    x := case when ca[i] ~ '^\d+$' then ca[i]::numeric else 0 end;
    y := case when cb[i] ~ '^\d+$' then cb[i]::numeric else 0 end;
    if x <> y then return case when x < y then -1 else 1 end; end if;
  end loop;
  if pa is not distinct from pb then return 0; end if;
  if pa is null then return 1; end if;
  if pb is null then return -1; end if;
  return case when pa collate "C" < pb collate "C" then -1 else 1 end;
end $$;

-- ── 2. token type ───────────────────────────────────────────────────────────────────────

-- Spec §13.1: the app's type when it is one we know, else inferred; null = never pushed to.
create or replace function ops.push_token_type(p_token text, p_platform text, p_type text)
returns text language sql immutable set search_path = '' as $$
  select case
    when coalesce(p_token, '') = '' then null
    when p_type in ('apns', 'fcm', 'expo') then p_type
    when p_token like 'ExponentPushToken[%' then 'expo'
    when p_platform = 'ios' and p_token ~ '^[0-9a-fA-F]{64}$' then 'apns'
    when p_platform = 'android' then 'fcm'
    else null
  end
$$;

alter table ops.installs add column push_token_type text check (push_token_type in ('apns', 'fcm', 'expo'));
comment on column ops.installs.push_token_type is 'Which service issued push_token (spec §13.1); null: unknown, never pushed to.';
update ops.installs set push_token_type = ops.push_token_type(push_token, platform, null) where push_token is not null;
create index installs_push on ops.installs (project_id, platform, last_seen_at) where push_token is not null;

-- check_in as before (20261222140000, renamed to ops), plus the token type. A token longer than
-- 4 KB is not a push token and is dropped.
create or replace function ops_api.check_in(p_key text, p_snapshot jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  pid uuid := ops_api.project_for(p_key); app jsonb := p_snapshot->'app'; ident jsonb := p_snapshot->'identity';
  token text := case when char_length(ident->>'pushToken') <= 4096 then nullif(ident->>'pushToken', '') end;
  plat text := coalesce(app->>'platform', 'unknown');
begin
  if pid is null then raise exception 'unknown key' using errcode = '28000'; end if;
  insert into ops.installs as i (
    project_id, install_id, platform, app_version, build, os_version, locale, region, install_source,
    sessions, update_outcome, update_target, update_rule, user_id, traits, push_token, push_token_type,
    first_seen_at, last_seen_at
  ) values (
    pid,
    p_snapshot->>'installId',
    plat,
    coalesce(app->>'version', '0.0.0'),
    (app->>'build')::integer,
    app->>'osVersion', app->>'locale', app->>'region', app->>'installSource',
    coalesce((p_snapshot->>'sessions')::integer, 1),
    p_snapshot->'update'->>'outcome', p_snapshot->'update'->>'target', p_snapshot->'update'->>'ruleId',
    ident->>'userId',
    coalesce(ident->'traits', '{}'),
    token,
    ops.push_token_type(token, plat, ident->>'pushTokenType'),
    coalesce((p_snapshot->>'firstSeenAt')::timestamptz, now()),
    now()
  )
  on conflict (project_id, install_id) do update set
    platform = excluded.platform, app_version = excluded.app_version, build = excluded.build,
    os_version = excluded.os_version, locale = excluded.locale, region = excluded.region,
    install_source = excluded.install_source,
    sessions = greatest(i.sessions, excluded.sessions),
    update_outcome = excluded.update_outcome, update_target = excluded.update_target,
    update_rule = excluded.update_rule,
    user_id = excluded.user_id, traits = excluded.traits,
    push_token = excluded.push_token, push_token_type = excluded.push_token_type,
    last_seen_at = now();
  perform ops_api.record_day(pid, p_snapshot->>'installId', plat, coalesce(app->>'version', '0.0.0'));
end $$;

-- ── 3. plan ─────────────────────────────────────────────────────────────────────────────

-- Mirror of PLANS[plan].limits.cloudPush. Change both together.
create or replace function ops.plan_cloud_push(p_plan text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_plan when 'pro' then true else false end
$$;

-- The project's plan includes cloud push (platform admins acting: always).
create or replace function ops.project_cloud_push(p_project uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (p_user is not null and ops.is_admin_user(p_user)) or coalesce((
    select ops.plan_cloud_push(coalesce(a.plan, 'free'))
    from ops.projects p left join ops.accounts a on a.id = p.account_id where p.id = p_project
  ), false)
$$;

-- ── 4. providers ────────────────────────────────────────────────────────────────────────

create table ops.push_providers (
  project_id uuid not null references ops.projects (id) on delete cascade,
  provider text not null check (provider in ('webhook', 'onesignal', 'apns', 'fcm', 'expo')),
  secret text not null check (char_length(secret) <= 20000),
  summary jsonb not null default '{}' check (jsonb_typeof(summary) = 'object' and octet_length(summary::text) <= 2000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  primary key (project_id, provider)
);
alter table ops.push_providers enable row level security;
create policy "no direct access" on ops.push_providers
  for all to anon, authenticated using (false) with check (false);
revoke all on ops.push_providers from public, anon, authenticated;
grant all on ops.push_providers to service_role;

-- ── 5. settings ─────────────────────────────────────────────────────────────────────────

create table ops.push_settings (
  project_id uuid primary key references ops.projects (id) on delete cascade,
  -- Remind outdated installs this many days after a new `latest` was published (null: off).
  auto_new_version_days integer check (auto_new_version_days between 1 and 60),
  -- Remind installs below `minimum` this many days after it was raised (null: off).
  auto_below_minimum_days integer check (auto_below_minimum_days between 0 and 60),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table ops.push_settings enable row level security;
create policy "owners read push settings" on ops.push_settings
  for select to authenticated using (ops.is_owner(project_id));
revoke all on ops.push_settings from public, anon, authenticated;
grant select on ops.push_settings to authenticated;
grant all on ops.push_settings to service_role;

-- ── 6. sends, deliveries, the ledger ────────────────────────────────────────────────────

create table ops.push_sends (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references ops.projects (id) on delete cascade,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  kind text not null check (kind in ('manual', 'auto')),
  via text not null check (via in ('webhook', 'onesignal', 'cloud')),
  platform text not null,
  audience jsonb not null,
  message jsonb not null,
  status text not null default 'sending' check (status in ('sending', 'done', 'failed')),
  -- Installs that matched when the send was created, and those skipped for the weekly cap.
  matched integer not null default 0,
  capped integer not null default 0,
  claimed integer not null default 0,
  sent integer not null default 0,
  failed integer not null default 0,
  invalid integer not null default 0,
  error text check (char_length(error) <= 64),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (project_id, idempotency_key)
);
create index push_sends_project on ops.push_sends (project_id, created_at desc);
alter table ops.push_sends enable row level security;
create policy "owners read push sends" on ops.push_sends
  for select to authenticated using (ops.is_owner(project_id) and created_at >= ops.history_since(project_id));
revoke all on ops.push_sends from public, anon, authenticated;
grant select (id, project_id, kind, via, platform, audience, message, status, matched, capped, claimed, sent, failed, invalid, error, created_by, created_at, finished_at)
  on ops.push_sends to authenticated;
grant all on ops.push_sends to service_role;

create table ops.push_deliveries (
  send_id uuid not null references ops.push_sends (id) on delete cascade,
  project_id uuid not null,
  install_id text not null,
  provider text not null check (provider in ('webhook', 'onesignal', 'apns', 'fcm', 'expo')),
  status text not null default 'claimed' check (status in ('claimed', 'sent', 'failed', 'invalid')),
  error text check (char_length(error) <= 64),
  -- md5 of the token sent to, so a dead token is only cleared while the install still has it.
  token_digest text not null,
  updated_at timestamptz not null default now(),
  primary key (send_id, install_id)
);
create index push_deliveries_install on ops.push_deliveries (project_id, install_id);

create table ops.push_cooldowns (
  project_id uuid not null references ops.projects (id) on delete cascade,
  install_id text not null,
  last_sent_at timestamptz not null,
  -- The value before the current claim, put back when that delivery fails.
  previous_sent_at timestamptz,
  send_id uuid,
  primary key (project_id, install_id)
);

alter table ops.push_deliveries enable row level security;
alter table ops.push_cooldowns enable row level security;
create policy "no direct access" on ops.push_deliveries for all to anon, authenticated using (false) with check (false);
create policy "no direct access" on ops.push_cooldowns for all to anon, authenticated using (false) with check (false);
revoke all on ops.push_deliveries, ops.push_cooldowns from public, anon, authenticated;
grant all on ops.push_deliveries, ops.push_cooldowns to service_role;

-- ── 7. the audience ─────────────────────────────────────────────────────────────────────

-- The audience, checked and normalised: { platform, outcomes: [recommended|required], below? }.
-- Raises 22023 with a short reason for anything else. `below` may not be above the platform's
-- latest (or minimum): reminders are for outdated installs only.
create or replace function ops.push_audience_check(p_project uuid, p_audience jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  plat text; outcomes text[]; below text; entry jsonb; ceiling text;
begin
  if p_audience is null or jsonb_typeof(p_audience) <> 'object' then raise exception 'audience' using errcode = '22023'; end if;
  plat := p_audience->>'platform';
  if plat is null or plat !~ '^[a-z][a-z0-9_-]{0,31}$' then raise exception 'audience.platform' using errcode = '22023'; end if;
  if p_audience ? 'outcomes' and jsonb_typeof(p_audience->'outcomes') <> 'array' then raise exception 'audience.outcomes' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct o order by o), '{}') into outcomes
  from jsonb_array_elements_text(coalesce(p_audience->'outcomes', '[]')) o;
  if not outcomes <@ array['recommended', 'required'] then raise exception 'audience.outcomes' using errcode = '22023'; end if;
  below := nullif(trim(coalesce(p_audience->>'below', '')), '');
  if below is not null then
    if below !~ '^[vV]?\d+(\.\d+){0,3}(-[0-9A-Za-z.-]+)?$' then raise exception 'audience.below' using errcode = '22023'; end if;
    select m.manifest->'platforms'->plat into entry from ops.manifests m where m.project_id = p_project;
    ceiling := coalesce(entry->>'latest', entry->>'minimum');
    if ceiling is null or ops.version_cmp(below, ceiling) > 0 then
      raise exception 'audience.below_above_latest' using errcode = '22023';
    end if;
  end if;
  if cardinality(outcomes) = 0 and below is null then raise exception 'audience.empty' using errcode = '22023'; end if;
  return jsonb_strip_nulls(jsonb_build_object('platform', plat, 'outcomes', to_jsonb(outcomes), 'below', below));
end $$;

-- Every install the (checked) audience matches, with what a delivery needs. The weekly cap is
-- not applied here: `capped` says whether the install had a reminder in the last 7 days.
create or replace function ops.push_audience(p_project uuid, p_audience jsonb)
returns table (
  install_id text, push_token text, token_type text, platform text, app_version text, locale text,
  user_id text, install_source text, target text, store_url text, capped boolean
) language sql stable security definer set search_path = '' as $$
  with a as (
    select p_audience->>'platform' as plat,
           array(select jsonb_array_elements_text(coalesce(p_audience->'outcomes', '[]'))) as outcomes,
           p_audience->>'below' as below
  ), e as (
    select coalesce((select m.manifest->'platforms'->(select plat from a) from ops.manifests m where m.project_id = p_project), '{}'::jsonb) as entry
  )
  select i.install_id, i.push_token, i.push_token_type, i.platform, i.app_version, i.locale, i.user_id, i.install_source,
         coalesce(nullif(i.update_target, ''), e.entry->>'latest', e.entry->>'minimum'),
         e.entry->>'storeUrl',
         exists (select 1 from ops.push_cooldowns c
                 where c.project_id = p_project and c.install_id = i.install_id and c.last_sent_at > now() - interval '7 days')
  from ops.installs i, a, e
  where i.project_id = p_project
    and i.platform = a.plat
    and i.push_token is not null and i.push_token_type is not null
    and i.last_seen_at > now() - interval '90 days'
    and not exists (
      select 1 from jsonb_array_elements_text(case when jsonb_typeof(e.entry->'exempt') = 'array' then e.entry->'exempt' else '[]' end) x
      where ops.version_cmp(i.app_version, x) = 0)
    and (
      i.update_outcome = any (a.outcomes)
      or ('required' = any (a.outcomes) and i.update_outcome = 'block')
      or (a.below is not null and ops.version_cmp(i.app_version, a.below) < 0)
    )
$$;

-- The message, checked: { <locale>: { title, body } }, 1–30 locales, title 1–80 and body 1–240
-- characters. Raises 22023.
create or replace function ops.push_message_check(p_message jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; n integer := 0;
begin
  if p_message is null or jsonb_typeof(p_message) <> 'object' then raise exception 'message' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p_message) loop
    n := n + 1;
    if k !~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$' then raise exception 'message.locale' using errcode = '22023'; end if;
    if jsonb_typeof(v) <> 'object' or jsonb_typeof(v->'title') <> 'string' or jsonb_typeof(v->'body') <> 'string'
       or char_length(trim(v->>'title')) not between 1 and 80 or char_length(trim(v->>'body')) not between 1 and 240 then
      raise exception 'message.text' using errcode = '22023';
    end if;
  end loop;
  if n not between 1 and 30 then raise exception 'message.locales' using errcode = '22023'; end if;
  return p_message;
end $$;

-- Cloud token types this project has credentials for.
create or replace function ops.push_cloud_types(p_project uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.provider order by p.provider), '{}') from ops.push_providers p
  where p.project_id = p_project and p.provider in ('apns', 'fcm', 'expo')
$$;

-- ── 8. dashboard (owners only) ──────────────────────────────────────────────────────────

create or replace function ops.push_require_owner(p_project uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not ops.is_owner(p_project) then raise exception 'only an owner of this app can send reminders' using errcode = 'PT403'; end if;
end $$;

-- Providers (summary only, never the secret), automatic settings and the plan.
create or replace function ops.push_overview(p_project uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ops.push_require_owner(p_project);
  return jsonb_build_object(
    'cloudPush', ops.project_cloud_push(p_project, (select auth.uid())),
    'providers', coalesce((
      select jsonb_agg(jsonb_build_object('provider', p.provider, 'summary', p.summary, 'updatedAt', p.updated_at) order by p.provider)
      from ops.push_providers p where p.project_id = p_project), '[]'::jsonb),
    'settings', coalesce((
      select jsonb_build_object('newVersionDays', s.auto_new_version_days, 'belowMinimumDays', s.auto_below_minimum_days)
      from ops.push_settings s where s.project_id = p_project), '{}'::jsonb));
end $$;

-- The dry run: how many installs a send would reach now. `ready` are those not capped and, for
-- cloud delivery, with a token type the project has credentials for.
create or replace function ops.push_audience_count(p_project uuid, p_audience jsonb, p_via text default 'cloud')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a jsonb; cloud text[]; r jsonb;
begin
  perform ops.push_require_owner(p_project);
  a := ops.push_audience_check(p_project, p_audience);
  cloud := ops.push_cloud_types(p_project);
  select jsonb_build_object(
    'matched', count(*),
    'capped', count(*) filter (where x.capped),
    'ready', count(*) filter (where not x.capped and (coalesce(p_via, 'cloud') <> 'cloud' or x.token_type = any (cloud))),
    'apns', count(*) filter (where x.token_type = 'apns'),
    'fcm', count(*) filter (where x.token_type = 'fcm'),
    'expo', count(*) filter (where x.token_type = 'expo'),
    'identified', count(*) filter (where x.user_id is not null))
  into r from ops.push_audience(p_project, a) x;
  return r || jsonb_build_object('audience', a);
end $$;

-- Automatic reminders (Pro). Nulls switch a reminder off, which every plan may do.
create or replace function ops.push_save_settings(p_project uuid, p_new_version_days integer, p_below_minimum_days integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ops.push_require_owner(p_project);
  if (p_new_version_days is not null or p_below_minimum_days is not null)
     and not ops.project_cloud_push(p_project, (select auth.uid())) then
    raise exception 'cloud_push: automatic reminders are part of Pro' using errcode = 'PT402', hint = 'Upgrade to Pro for automatic reminders.';
  end if;
  insert into ops.push_settings (project_id, auto_new_version_days, auto_below_minimum_days, updated_by)
  values (p_project, p_new_version_days, p_below_minimum_days, (select auth.uid()))
  on conflict (project_id) do update set
    auto_new_version_days = excluded.auto_new_version_days,
    auto_below_minimum_days = excluded.auto_below_minimum_days,
    updated_at = now(), updated_by = excluded.updated_by;
end $$;

create or replace function ops.push_remove_provider(p_project uuid, p_provider text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ops.push_require_owner(p_project);
  delete from ops.push_providers where project_id = p_project and provider = p_provider;
end $$;

-- ── 9. the edge function (service role) ─────────────────────────────────────────────────

-- Stores a provider's encrypted credentials. Cloud providers need the plan.
create or replace function ops_api.push_save_provider(p_user uuid, p_project uuid, p_provider text, p_secret text, p_summary jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or not ops.is_owner_user(p_project, p_user) then
    raise exception 'only an owner of this app can set up push' using errcode = 'PT403';
  end if;
  if p_provider not in ('webhook', 'onesignal', 'apns', 'fcm', 'expo') then raise exception 'provider' using errcode = '22023'; end if;
  if p_provider in ('apns', 'fcm', 'expo') and not ops.project_cloud_push(p_project, p_user) then
    raise exception 'cloud_push: IAUTI Cloud delivery is part of Pro' using errcode = 'PT402', hint = 'Upgrade to Pro, or send through your webhook or OneSignal.';
  end if;
  insert into ops.push_providers (project_id, provider, secret, summary, updated_by)
  values (p_project, p_provider, p_secret, coalesce(p_summary, '{}'), p_user)
  on conflict (project_id, provider) do update set
    secret = excluded.secret, summary = excluded.summary, updated_at = now(), updated_by = excluded.updated_by;
end $$;

create or replace function ops_api.push_provider_secrets(p_project uuid)
returns table (provider text, secret text, summary jsonb)
language sql stable security definer set search_path = '' as $$
  select p.provider, p.secret, p.summary from ops.push_providers p where p.project_id = p_project
$$;

-- Creates a send, or returns the one with the same idempotency key (`created` false: nothing
-- new happens). A manual send needs an owner; cloud delivery and automatic sends need the plan;
-- the provider must be set up.
create or replace function ops_api.push_create_send(
  p_user uuid, p_project uuid, p_key text, p_kind text, p_via text, p_audience jsonb, p_message jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a jsonb; s ops.push_sends; inserted integer; counts record;
begin
  if p_kind = 'manual' and (p_user is null or not ops.is_owner_user(p_project, p_user)) then
    raise exception 'only an owner of this app can send reminders' using errcode = 'PT403';
  end if;
  if p_kind not in ('manual', 'auto') or p_via not in ('webhook', 'onesignal', 'cloud') then
    raise exception 'kind or via' using errcode = '22023';
  end if;
  select * into s from ops.push_sends x where x.project_id = p_project and x.idempotency_key = p_key;
  if s.id is not null then
    return jsonb_build_object('id', s.id, 'created', false, 'status', s.status, 'via', s.via, 'audience', s.audience, 'message', s.message, 'matched', s.matched);
  end if;
  if (p_via = 'cloud' or p_kind = 'auto') and not ops.project_cloud_push(p_project, p_user) then
    raise exception 'cloud_push: IAUTI Cloud delivery is part of Pro' using errcode = 'PT402', hint = 'Upgrade to Pro, or send through your webhook or OneSignal.';
  end if;
  if (p_via = 'cloud' and cardinality(ops.push_cloud_types(p_project)) = 0)
     or (p_via <> 'cloud' and not exists (select 1 from ops.push_providers p where p.project_id = p_project and p.provider = p_via)) then
    raise exception 'no_provider: set up a push provider first' using errcode = 'PT409';
  end if;
  a := ops.push_audience_check(p_project, p_audience);
  perform ops.push_message_check(p_message);
  select count(*) as matched, count(*) filter (where x.capped) as capped into counts from ops.push_audience(p_project, a) x;
  insert into ops.push_sends (project_id, idempotency_key, kind, via, platform, audience, message, matched, capped, created_by)
  values (p_project, p_key, p_kind, p_via, a->>'platform', a, p_message, counts.matched, counts.capped, p_user)
  on conflict (project_id, idempotency_key) do nothing
  returning * into s;
  get diagnostics inserted = row_count;
  if inserted = 0 then
    select * into s from ops.push_sends x where x.project_id = p_project and x.idempotency_key = p_key;
  end if;
  return jsonb_build_object('id', s.id, 'created', inserted > 0, 'status', s.status, 'via', s.via, 'audience', s.audience, 'message', s.message, 'matched', s.matched);
end $$;

-- Takes up to p_limit installs for a send: in its audience, not in the send yet, not capped,
-- and (cloud) with a token type that has credentials. Each claim takes the install's cooldown row
-- (the weekly cap) first; an install another send claimed in the meantime is skipped.
create or replace function ops_api.push_claim(p_send uuid, p_limit integer default 500)
returns table (
  install_id text, install_hash text, user_id text, push_token text, token_type text, platform text,
  app_version text, target text, store_url text, locale text, install_source text, provider text
) language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare s ops.push_sends; cloud text[]; n integer;
begin
  select * into s from ops.push_sends x where x.id = p_send for update;
  if s.id is null then raise exception 'unknown send' using errcode = 'P0002'; end if;
  if s.status <> 'sending' then return; end if;
  cloud := ops.push_cloud_types(s.project_id);
  create temporary table if not exists pg_temp.push_claim_batch (
    install_id text, push_token text, token_type text, platform text, app_version text, locale text,
    user_id text, install_source text, target text, store_url text, provider text
  ) on commit drop;
  truncate pg_temp.push_claim_batch;
  insert into pg_temp.push_claim_batch
  select a.install_id, a.push_token, a.token_type, a.platform, a.app_version, a.locale, a.user_id, a.install_source,
         a.target, a.store_url, case when s.via = 'cloud' then a.token_type else s.via end
  from ops.push_audience(s.project_id, s.audience) a
  where not a.capped
    and (s.via <> 'cloud' or a.token_type = any (cloud))
    and not exists (select 1 from ops.push_deliveries d where d.send_id = s.id and d.install_id = a.install_id)
  order by a.install_id
  limit greatest(least(coalesce(p_limit, 500), 1000), 1);

  with claimed as (
    insert into ops.push_cooldowns as c (project_id, install_id, last_sent_at, previous_sent_at, send_id)
    select s.project_id, b.install_id, now(), null, s.id from pg_temp.push_claim_batch b
    on conflict (project_id, install_id) do update
      set previous_sent_at = c.last_sent_at, last_sent_at = now(), send_id = excluded.send_id
      where c.last_sent_at <= now() - interval '7 days'
    returning c.install_id
  )
  delete from pg_temp.push_claim_batch b where not exists (select 1 from claimed c where c.install_id = b.install_id);

  insert into ops.push_deliveries (send_id, project_id, install_id, provider, token_digest)
  select s.id, s.project_id, b.install_id, b.provider, md5(b.push_token) from pg_temp.push_claim_batch b;
  get diagnostics n = row_count;
  update ops.push_sends set claimed = claimed + n where id = s.id;

  return query
  select b.install_id, encode(extensions.digest(b.install_id, 'sha256'), 'hex'), b.user_id, b.push_token, b.token_type,
         b.platform, b.app_version, b.target, b.store_url, b.locale, b.install_source, b.provider
  from pg_temp.push_claim_batch b order by b.install_id;
end $$;

-- Results of a batch: [{ installId, status: sent | failed | invalid, error? }]. A failed or
-- invalid delivery gives the install its previous cooldown back; invalid also clears the token
-- (APNs 410, FCM UNREGISTERED, Expo DeviceNotRegistered) while the install still has it.
create or replace function ops_api.push_record(p_send uuid, p_results jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare s ops.push_sends;
begin
  select * into s from ops.push_sends x where x.id = p_send;
  if s.id is null then raise exception 'unknown send' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_results) <> 'array' then raise exception 'results' using errcode = '22023'; end if;
  create temporary table if not exists pg_temp.push_record_batch (install_id text, status text, error text) on commit drop;
  truncate pg_temp.push_record_batch;
  insert into pg_temp.push_record_batch
  select r->>'installId', r->>'status', left(r->>'error', 64) from jsonb_array_elements(p_results) r
  where r->>'status' in ('sent', 'failed', 'invalid');

  with changed as (
    update ops.push_deliveries d set status = b.status, error = b.error, updated_at = now()
    from pg_temp.push_record_batch b
    where d.send_id = s.id and d.install_id = b.install_id and d.status = 'claimed'
    returning d.install_id, d.status, d.token_digest
  ), released as (
    update ops.push_cooldowns c set last_sent_at = coalesce(c.previous_sent_at, '-infinity'), previous_sent_at = null
    from changed x
    where x.status in ('failed', 'invalid') and c.project_id = s.project_id and c.install_id = x.install_id and c.send_id = s.id
    returning c.install_id
  ), cleared as (
    update ops.installs i set push_token = null, push_token_type = null
    from changed x
    where x.status = 'invalid' and i.project_id = s.project_id and i.install_id = x.install_id and md5(i.push_token) = x.token_digest
    returning i.install_id
  )
  update ops.push_sends set
    sent = sent + (select count(*) from changed where status = 'sent'),
    failed = failed + (select count(*) from changed where status = 'failed'),
    invalid = invalid + (select count(*) from changed where status = 'invalid')
  where id = s.id;
end $$;

-- Ends a send. Deliveries still claimed (the function stopped mid-batch) stay as they are: they
-- may have gone out, so their cooldown is kept.
create or replace function ops_api.push_finish(p_send uuid, p_status text, p_error text default null)
returns void language sql security definer set search_path = '' as $$
  update ops.push_sends set status = case when p_status in ('done', 'failed') then p_status else 'failed' end,
    error = left(p_error, 64), finished_at = now()
  where id = p_send and status = 'sending'
$$;

-- What the send's providers need to know about the project.
create or replace function ops_api.push_send_context(p_send uuid)
returns table (project_id uuid, project_slug text, project_name text, via text, platform text, message jsonb, platform_message jsonb)
language sql stable security definer set search_path = '' as $$
  select s.project_id, p.slug, p.name, s.via, s.platform, s.message, m.manifest->'platforms'->s.platform->'message'
  from ops.push_sends s join ops.projects p on p.id = s.project_id left join ops.manifests m on m.project_id = s.project_id
  where s.id = p_send
$$;

-- Automatic reminders due now (Pro projects with cloud credentials and a setting on): per
-- platform, `new_version` once the current `latest` has been published for the set days, and
-- `below_minimum` once the current `minimum` has. `since` is when that value was first published
-- in an unbroken run of manifest revisions.
create or replace function ops_api.push_auto_candidates()
returns table (project_id uuid, platform text, kind text, version text, since timestamptz, message jsonb)
language sql stable security definer set search_path = '' as $$
  with cur as (
    select m.project_id, e.key as platform, e.value as entry, s.auto_new_version_days, s.auto_below_minimum_days
    from ops.push_settings s
    join ops.projects p on p.id = s.project_id
    left join ops.accounts a on a.id = p.account_id
    join ops.manifests m on m.project_id = s.project_id
    cross join lateral jsonb_each(case when jsonb_typeof(m.manifest->'platforms') = 'object' then m.manifest->'platforms' else '{}' end) e
    where ops.plan_cloud_push(coalesce(a.plan, 'free'))
      and cardinality(ops.push_cloud_types(s.project_id)) > 0
      and jsonb_typeof(e.value) = 'object'
  ), wanted as (
    select c.project_id, c.platform, 'new_version'::text as kind, c.entry->>'latest' as version, c.auto_new_version_days as days, 'latest' as field, c.entry
    from cur c where c.auto_new_version_days is not null and c.entry->>'latest' is not null
    union all
    select c.project_id, c.platform, 'below_minimum', c.entry->>'minimum', c.auto_below_minimum_days, 'minimum', c.entry
    from cur c where c.auto_below_minimum_days is not null and c.entry->>'minimum' is not null
  ), dated as (
    select w.*, (
      select min(h.published_at) from ops.manifest_history h
      where h.project_id = w.project_id
        and h.manifest->'platforms'->w.platform->>w.field = w.version
        and h.revision > coalesce((
          select max(h2.revision) from ops.manifest_history h2
          where h2.project_id = w.project_id
            and (h2.manifest->'platforms'->w.platform->>w.field) is distinct from w.version), 0)
    ) as since
    from wanted w
  )
  select d.project_id, d.platform, d.kind, d.version, d.since, d.entry->'message'
  from dated d
  where d.since is not null and d.since <= now() - make_interval(days => d.days)
  order by d.project_id, d.platform, d.kind
$$;

-- ── 10. schedule ────────────────────────────────────────────────────────────────────────

-- POSTs to <platform_functions_url>/<path> with the jobs secret, both from Vault. Missing
-- ones are a notice.
create or replace function ops.trigger_job(p_path text)
returns void language plpgsql security definer set search_path = '' as $$
declare base text; secret text;
begin
  if p_path !~ '^[a-z][a-z0-9/-]{0,63}$' then raise exception 'path' using errcode = '22023'; end if;
  if to_regnamespace('vault') is null or to_regnamespace('net') is null then
    raise notice 'jobs: vault or pg_net missing, % not called', p_path;
    return;
  end if;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'platform_functions_url' limit 1$q$ into base;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'jobs_cron_secret' limit 1$q$ into secret;
  if base is null or secret is null then
    raise notice 'jobs: set the vault secrets platform_functions_url and jobs_cron_secret';
    return;
  end if;
  execute $q$select net.http_post(url := $1, headers := $2, body := '{}'::jsonb, timeout_milliseconds := 120000)$q$
    using rtrim(base, '/') || '/' || p_path,
          jsonb_build_object('content-type', 'application/json', 'x-cron-secret', secret);
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron;
    perform cron.schedule('push-reminders', '0 9 * * *', $c$select ops.trigger_job('push/auto')$c$);
  else
    raise notice 'pg_cron or pg_net not available: push-reminders not scheduled';
  end if;
end $$;

-- ── grants ──────────────────────────────────────────────────────────────────────────────

revoke execute on function ops.version_cmp(text, text) from public, anon, authenticated;
revoke execute on function ops.push_token_type(text, text, text) from public, anon, authenticated;
grant execute on function ops.push_token_type(text, text, text) to service_role;   -- check_in runs as service_role
revoke execute on function ops.plan_cloud_push(text) from public, anon, authenticated;
revoke execute on function ops.project_cloud_push(uuid, uuid) from public, anon, authenticated;
revoke execute on function ops.push_audience_check(uuid, jsonb) from public, anon, authenticated;
revoke execute on function ops.push_audience(uuid, jsonb) from public, anon, authenticated;
revoke execute on function ops.push_message_check(jsonb) from public, anon, authenticated;
revoke execute on function ops.push_cloud_types(uuid) from public, anon, authenticated;
revoke execute on function ops.push_require_owner(uuid) from public, anon, authenticated;
revoke execute on function ops.trigger_job(text) from public, anon, authenticated;
grant execute on function ops.push_overview(uuid) to authenticated;
grant execute on function ops.push_audience_count(uuid, jsonb, text) to authenticated;
grant execute on function ops.push_save_settings(uuid, integer, integer) to authenticated;
grant execute on function ops.push_remove_provider(uuid, text) to authenticated;

revoke execute on function ops_api.push_save_provider(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke execute on function ops_api.push_provider_secrets(uuid) from public, anon, authenticated;
revoke execute on function ops_api.push_create_send(uuid, uuid, text, text, text, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function ops_api.push_claim(uuid, integer) from public, anon, authenticated;
revoke execute on function ops_api.push_record(uuid, jsonb) from public, anon, authenticated;
revoke execute on function ops_api.push_finish(uuid, text, text) from public, anon, authenticated;
revoke execute on function ops_api.push_send_context(uuid) from public, anon, authenticated;
revoke execute on function ops_api.push_auto_candidates() from public, anon, authenticated;
grant execute on function ops_api.push_save_provider(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function ops_api.push_provider_secrets(uuid) to service_role;
grant execute on function ops_api.push_create_send(uuid, uuid, text, text, text, jsonb, jsonb) to service_role;
grant execute on function ops_api.push_claim(uuid, integer) to service_role;
grant execute on function ops_api.push_record(uuid, jsonb) to service_role;
grant execute on function ops_api.push_finish(uuid, text, text) to service_role;
grant execute on function ops_api.push_send_context(uuid) to service_role;
grant execute on function ops_api.push_auto_candidates() to service_role;
grant execute on function ops_api.check_in(text, jsonb) to service_role;
