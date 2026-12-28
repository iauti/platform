-- Install cap: above the plan's monthly active installs, a 7-day grace, then feedback screenshots
-- and IAUTI Cloud sends pause until the account is back under the limit or on a larger plan.
-- Above 120% of the limit they pause right away. Check-ins, update rules and feedback text are
-- never refused. Replaces Studio's paid extra installs (terms §3).
--
-- 1. ops.accounts.installs_counted / installs_counted_at / installs_over_since: the daily count and
--    the first daily count above the limit (null when under).
-- 2. Mirrors of PLANS[plan].limits.monthlyActiveInstalls and INSTALL_CAP (packages/billing, checked
--    by test/sql-mirror.test.ts): ops.plan_install_limit, ops.install_capped. The plan is read live,
--    so an upgrade lifts the cap at once.
-- 3. ops.refresh_install_caps(), run daily at 06:50 UTC by pg_cron (and once here).
-- 4. Readers: ops.account_install_state (dashboard), ops_api.project_entitlements (platform-api:
--    screenshots), ops.project_install_capped (push sends, automatic reminders).
-- 5. Cloud push errors name Indie, the cheapest plan with cloud push, instead of Pro.

-- ── 1. columns ──────────────────────────────────────────────────────────────────────────

alter table ops.accounts
  add column installs_counted integer not null default 0 check (installs_counted >= 0),
  add column installs_counted_at timestamptz,
  add column installs_over_since timestamptz;
comment on column ops.accounts.installs_over_since is
  'First daily count above the plan''s monthly active installs; null while under. Starts the 7-day grace.';

-- ── 2. mirrors. Change both together. ───────────────────────────────────────────────────

create or replace function ops.plan_install_limit(p_plan text)
returns integer language sql immutable set search_path = '' as $$
  select case p_plan when 'indie' then 5000 when 'pro' then 25000 when 'studio' then 100000 else 1000 end
$$;

-- INSTALL_CAP: graceDays 7, ratio 1.2.
create or replace function ops.install_capped(p_plan text, p_installs bigint, p_over_since timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(p_installs, 0) > ops.plan_install_limit(coalesce(p_plan, 'free'))
    and (coalesce(p_installs, 0) > ops.plan_install_limit(coalesce(p_plan, 'free')) * 1.2
         or (p_over_since is not null and p_over_since <= now() - interval '7 days'))
$$;

-- ── 3. the daily count ──────────────────────────────────────────────────────────────────

-- Installs seen in the last 30 days per account (the same count as ops.account_usage).
create or replace function ops.refresh_install_caps()
returns integer language plpgsql volatile security definer set search_path = '' as $$
declare changed integer;
begin
  with counts as (
    select a.id, a.plan, (
      select count(*) from ops.installs i join ops.projects p on p.id = i.project_id
      where p.account_id = a.id and i.last_seen_at > now() - interval '30 days') as n
    from ops.accounts a
  )
  update ops.accounts a set
    installs_counted = c.n,
    installs_counted_at = now(),
    installs_over_since = case when c.n > ops.plan_install_limit(coalesce(c.plan, 'free')) then coalesce(a.installs_over_since, now()) end
  from counts c where c.id = a.id;
  get diagnostics changed = row_count;
  return changed;
end $$;

select ops.refresh_install_caps();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('install-caps', '50 6 * * *', 'select ops.refresh_install_caps()');
  else
    raise notice 'pg_cron not available: install-caps not scheduled';
  end if;
end $$;

-- ── 4. readers ──────────────────────────────────────────────────────────────────────────

create or replace function ops.account_capped(p_account uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select ops.install_capped(a.plan, a.installs_counted, a.installs_over_since)
                   from ops.accounts a where a.id = p_account), false)
$$;

create or replace function ops.project_install_capped(p_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select ops.account_capped(p.account_id) from ops.projects p where p.id = p_project), false)
$$;

-- For the dashboard banner: the daily count, since when it is over, and whether it is capped.
create or replace function ops.account_install_state(p_account uuid)
returns table (installs_counted integer, installs_over_since timestamptz, installs_capped boolean)
language sql stable security definer set search_path = '' as $$
  select a.installs_counted, a.installs_over_since, ops.install_capped(a.plan, a.installs_counted, a.installs_over_since)
  from ops.accounts a
  where a.id = p_account and ops.can_read_account(p_account)
$$;

-- project_plan and the cap, for a public key (platform-api: screenshots). No account reads as Free.
create or replace function ops_api.project_entitlements(p_key text)
returns table (project_id uuid, plan text, installs_capped boolean) language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(a.plan, 'free'), coalesce(ops.install_capped(a.plan, a.installs_counted, a.installs_over_since), false)
  from ops.projects p left join ops.accounts a on a.id = p.account_id
  where p.public_key = p_key
$$;

-- ── 5. push: the cap on sends, and errors that name Indie ───────────────────────────────

create or replace function ops.push_save_settings(p_project uuid, p_new_version_days integer, p_below_minimum_days integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform ops.push_require_owner(p_project);
  if (p_new_version_days is not null or p_below_minimum_days is not null)
     and not ops.project_cloud_push(p_project, (select auth.uid())) then
    raise exception 'cloud_push: automatic reminders are part of Indie and up' using errcode = 'PT402', hint = 'Upgrade to Indie for automatic reminders.';
  end if;
  insert into ops.push_settings (project_id, auto_new_version_days, auto_below_minimum_days, updated_by)
  values (p_project, p_new_version_days, p_below_minimum_days, (select auth.uid()))
  on conflict (project_id) do update set
    auto_new_version_days = excluded.auto_new_version_days,
    auto_below_minimum_days = excluded.auto_below_minimum_days,
    updated_at = now(), updated_by = excluded.updated_by;
end $$;

create or replace function ops_api.push_save_provider(p_user uuid, p_project uuid, p_provider text, p_secret text, p_summary jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or not ops.is_owner_user(p_project, p_user) then
    raise exception 'only an owner of this app can set up push' using errcode = 'PT403';
  end if;
  if p_provider not in ('webhook', 'onesignal', 'apns', 'fcm', 'expo') then raise exception 'provider' using errcode = '22023'; end if;
  if p_provider in ('apns', 'fcm', 'expo') and not ops.project_cloud_push(p_project, p_user) then
    raise exception 'cloud_push: IAUTI Cloud delivery is part of Indie and up' using errcode = 'PT402', hint = 'Upgrade to Indie, or send through your webhook or OneSignal.';
  end if;
  insert into ops.push_providers (project_id, provider, secret, summary, updated_by)
  values (p_project, p_provider, p_secret, coalesce(p_summary, '{}'), p_user)
  on conflict (project_id, provider) do update set
    secret = excluded.secret, summary = excluded.summary, updated_at = now(), updated_by = excluded.updated_by;
end $$;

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
    raise exception 'cloud_push: IAUTI Cloud delivery is part of Indie and up' using errcode = 'PT402', hint = 'Upgrade to Indie, or send through your webhook or OneSignal.';
  end if;
  if (p_via = 'cloud' or p_kind = 'auto') and not (p_user is not null and ops.is_admin_user(p_user)) and ops.project_install_capped(p_project) then
    raise exception 'install_cap: the account is over its plan''s monthly active installs, IAUTI Cloud push is paused' using errcode = 'PT402', hint = 'Upgrade the plan, or send through your webhook or OneSignal.';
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
      and not coalesce(ops.install_capped(a.plan, a.installs_counted, a.installs_over_since), false)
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

revoke execute on function ops.plan_install_limit(text) from public, anon, authenticated;
revoke execute on function ops.install_capped(text, bigint, timestamptz) from public, anon, authenticated;
revoke execute on function ops.refresh_install_caps() from public, anon, authenticated;
revoke execute on function ops.account_capped(uuid) from public, anon, authenticated;
revoke execute on function ops.project_install_capped(uuid) from public, anon, authenticated;
revoke execute on function ops.account_install_state(uuid) from public, anon;
grant execute on function ops.account_install_state(uuid) to authenticated;
revoke execute on function ops_api.project_entitlements(text) from public, anon, authenticated;
grant execute on function ops_api.project_entitlements(text) to service_role;
