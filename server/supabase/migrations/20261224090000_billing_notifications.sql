-- Billing accounts, plans and notification preferences.
--
-- Plans live in code (packages/billing/src/plans.ts). The database keeps who is on which plan
-- and mirrors one limit it must enforce itself: how many apps an account may own
-- (`ops.plan_app_limit`, checked against the catalogue by packages/billing/test/sql-mirror.test.ts).
--
-- 1. ops.accounts: one billing account per owner (the user who creates apps). Projects point at
--    the account that owns them. Every user starts on Free; the account is created the first
--    time they own a project or open billing. Members of an account's projects can read it;
--    only service_role (the billing edge function's Stripe webhook) writes plan state.
-- 2. Existing projects are attached to their first owner's account. Accounts of platform admins
--    start on Pro (comped, no subscription) so the operator's own apps keep their screenshots.
-- 3. create_app / create_project refuse a new app over the plan's limit (SQLSTATE PT402, HTTP 402
--    through PostgREST). Platform admins are not limited.
-- 4. ops.billing_events: Stripe event ids already applied (webhook idempotency).
-- 5. ops.notification_preferences: per member and project; no row means everything on.
-- 6. ops_api functions the edge functions call (service role only): billing store, plan lookup
--    for screenshots, report/reply variants that say what happened (for notifications), and
--    the notification directory.

-- ── 1. accounts ─────────────────────────────────────────────────────────────────────────

create table ops.accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  subscription_status text check (subscription_status in (
    'incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')),
  price_lookup_key text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  -- `created` of the newest Stripe event applied; older events arriving late change nothing.
  stripe_event_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table ops.projects add column account_id uuid references ops.accounts (id) on delete set null;
create index projects_account on ops.projects (account_id);

-- The account a signed-in user may read: their own, one whose projects they are a member of, or any as admin.
create or replace function ops.can_read_account(p_account uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ops.accounts a where a.id = p_account and a.owner_id = (select auth.uid()))
      or exists (
        select 1 from ops.projects p join ops.members m on m.project_id = p.id
        where p.account_id = p_account and m.user_id = (select auth.uid())
      )
      or ops.is_admin()
$$;

alter table ops.accounts enable row level security;
create policy "members read their accounts" on ops.accounts
  for select to authenticated using (ops.can_read_account(id));
revoke all on ops.accounts from public, anon, authenticated;
grant select on ops.accounts to authenticated;
grant all on ops.accounts to service_role;

-- The user's account, created on first use. Internal: called by definer functions and service_role.
create or replace function ops.ensure_account(p_user uuid)
returns ops.accounts language plpgsql security definer set search_path = '' as $$
declare a ops.accounts;
begin
  insert into ops.accounts (owner_id) values (p_user) on conflict (owner_id) do nothing;
  select * into a from ops.accounts where owner_id = p_user;
  return a;
end $$;

-- A project gets the account of its first owner (create_app, create_project, scripts).
create or replace function ops.assign_project_account()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'owner' then
    update ops.projects set account_id = (ops.ensure_account(new.user_id)).id
     where id = new.project_id and account_id is null;
  end if;
  return new;
end $$;
create trigger members_assign_account after insert on ops.members
  for each row execute function ops.assign_project_account();

-- ── 2. backfill ─────────────────────────────────────────────────────────────────────────

insert into ops.accounts (owner_id, plan)
select distinct m.user_id,
  case when exists (
    select 1 from auth.users u join ops.admins ad on ad.email = lower(u.email)
    where u.id = m.user_id and u.email_confirmed_at is not null
  ) then 'pro' else 'free' end
from ops.members m where m.role = 'owner'
on conflict (owner_id) do nothing;

update ops.projects p set account_id = a.id
from (
  select distinct on (m.project_id) m.project_id, m.user_id
  from ops.members m where m.role = 'owner' order by m.project_id, m.created_at
) first_owner
join ops.accounts a on a.owner_id = first_owner.user_id
where p.id = first_owner.project_id and p.account_id is null;

-- ── 3. the app limit ────────────────────────────────────────────────────────────────────

-- Mirror of PLANS[plan].limits.apps (null = unlimited). Change both together.
create or replace function ops.plan_app_limit(p_plan text)
returns integer language sql immutable set search_path = '' as $$
  select case p_plan when 'pro' then null else 1 end
$$;

-- Raises PT402 when the caller's account may not own another app.
create or replace function ops.check_app_limit(p_account uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare lim integer; owned integer; plan_name text;
begin
  if ops.is_admin() then return; end if;
  select a.plan into plan_name from ops.accounts a where a.id = p_account;
  lim := ops.plan_app_limit(coalesce(plan_name, 'free'));
  if lim is null then return; end if;
  select count(*) into owned from ops.projects p where p.account_id = p_account;
  if owned >= lim then
    raise exception 'app_limit: the % plan includes % app(s)', initcap(coalesce(plan_name, 'free')), lim
      using errcode = 'PT402', hint = 'Upgrade to Pro to add more apps.';
  end if;
end $$;

create or replace function ops.create_app(p_slug text, p_name text, p_manifest jsonb default '{}'::jsonb)
returns ops.projects language plpgsql security definer set search_path = '' as $$
declare p ops.projects; m jsonb; acct uuid;
begin
  if (select auth.uid()) is null then raise exception 'sign in first'; end if;
  if p_manifest is null or jsonb_typeof(p_manifest) <> 'object' then raise exception 'the manifest must be a JSON object'; end if;
  if p_manifest ? 'platforms' and jsonb_typeof(p_manifest->'platforms') <> 'object' then
    raise exception 'manifest platforms must be an object';
  end if;
  acct := (ops.ensure_account((select auth.uid()))).id;
  perform ops.check_app_limit(acct);
  insert into ops.projects (slug, name, account_id) values (p_slug, p_name, acct) returning * into p;
  insert into ops.members (project_id, user_id, role) values (p.id, (select auth.uid()), 'owner');
  m := jsonb_build_object('platforms', '{}'::jsonb) || p_manifest || jsonb_build_object(
    'schemaVersion', 1,
    'app', p_slug,
    'manifestVersion', 1,
    'publishedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  insert into ops.manifests (project_id, manifest, updated_by) values (p.id, m, (select auth.uid()));
  insert into ops.manifest_history (project_id, revision, manifest, published_by) values (p.id, 1, m, (select auth.uid()));
  return p;
end $$;

create or replace function ops.create_project(p_slug text, p_name text)
returns ops.projects language plpgsql security definer set search_path = '' as $$
declare p ops.projects; acct uuid;
begin
  if (select auth.uid()) is null then raise exception 'sign in first'; end if;
  acct := (ops.ensure_account((select auth.uid()))).id;
  perform ops.check_app_limit(acct);
  insert into ops.projects (slug, name, account_id) values (p_slug, p_name, acct) returning * into p;
  insert into ops.members (project_id, user_id, role) values (p.id, (select auth.uid()), 'owner');
  insert into ops.manifests (project_id, manifest)
  values (p.id, jsonb_build_object('schemaVersion', 1, 'app', p_slug, 'manifestVersion', 1, 'platforms', '{}'::jsonb));
  insert into ops.manifest_history (project_id, revision, manifest, published_by)
  select p.id, 1, m.manifest, (select auth.uid()) from ops.manifests m where m.project_id = p.id;
  return p;
end $$;

-- The signed-in user's own account (created on first use) for the billing page and the wizard.
create or replace function ops.my_account()
returns ops.accounts language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'sign in first'; end if;
  return ops.ensure_account((select auth.uid()));
end $$;

-- What an account uses: apps it owns, installs seen in the last 30 days across them, members
-- besides the owner.
create or replace function ops.account_usage(p_account uuid)
returns table (apps bigint, active_installs bigint, extra_members bigint)
language sql stable security definer set search_path = '' as $$
  select
    (select count(*) from ops.projects p where p.account_id = p_account),
    (select count(*) from ops.installs i join ops.projects p on p.id = i.project_id
      where p.account_id = p_account and i.last_seen_at > now() - interval '30 days'),
    (select count(distinct m.user_id) from ops.members m join ops.projects p on p.id = m.project_id
      join ops.accounts a on a.id = p.account_id
      where p.account_id = p_account and m.user_id <> a.owner_id)
  where ops.can_read_account(p_account)
$$;

-- ── 4. processed Stripe events ──────────────────────────────────────────────────────────

create table ops.billing_events (
  id text primary key check (char_length(id) <= 255),
  type text not null,
  processed_at timestamptz not null default now()
);
alter table ops.billing_events enable row level security;
create policy "no direct access" on ops.billing_events
  for all to anon, authenticated using (false) with check (false);
revoke all on ops.billing_events from public, anon, authenticated;
grant all on ops.billing_events to service_role;

-- ── 5. notification preferences ─────────────────────────────────────────────────────────

create table ops.notification_preferences (
  project_id uuid not null,
  user_id uuid not null,
  -- A new feedback report arrived.
  feedback boolean not null default true,
  -- An app user replied in a feedback thread.
  replies boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (project_id, user_id),
  foreign key (project_id, user_id) references ops.members (project_id, user_id) on delete cascade
);
alter table ops.notification_preferences enable row level security;
create policy "members read their preferences" on ops.notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy "members add their preferences" on ops.notification_preferences
  for insert to authenticated with check (user_id = (select auth.uid()) and ops.is_member(project_id));
create policy "members change their preferences" on ops.notification_preferences
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and ops.is_member(project_id));
revoke all on ops.notification_preferences from public, anon, authenticated;
grant select, insert (project_id, user_id, feedback, replies, updated_at), update (feedback, replies, updated_at)
  on ops.notification_preferences to authenticated;
grant all on ops.notification_preferences to service_role;

-- ── 6. ops_api (service role) ───────────────────────────────────────────────────────────

create or replace function ops_api.billing_find_account(p_account uuid, p_subscription text, p_customer text)
returns setof ops.accounts language sql stable set search_path = '' as $$
  select a.* from ops.accounts a
  where (p_account is not null and a.id = p_account)
     or (p_subscription is not null and a.stripe_subscription_id = p_subscription)
     or (p_customer is not null and a.stripe_customer_id = p_customer)
  order by (a.id = p_account) is true desc, (a.stripe_subscription_id = p_subscription) is true desc
  limit 1
$$;

create or replace function ops_api.billing_account_for_user(p_user uuid)
returns setof ops.accounts language sql set search_path = '' as $$
  select * from ops.ensure_account(p_user)
$$;

-- Applies a patch of known columns (snake_case keys); keys not in the patch keep their value.
create or replace function ops_api.billing_update_account(p_account uuid, p_patch jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(p_patch) <> 'object' then raise exception 'patch must be an object' using errcode = '22023'; end if;
  update ops.accounts a set
    plan = case when p_patch ? 'plan' then p_patch->>'plan' else a.plan end,
    stripe_customer_id = case when p_patch ? 'stripe_customer_id' then p_patch->>'stripe_customer_id' else a.stripe_customer_id end,
    stripe_subscription_id = case when p_patch ? 'stripe_subscription_id' then p_patch->>'stripe_subscription_id' else a.stripe_subscription_id end,
    subscription_status = case when p_patch ? 'subscription_status' then p_patch->>'subscription_status' else a.subscription_status end,
    price_lookup_key = case when p_patch ? 'price_lookup_key' then p_patch->>'price_lookup_key' else a.price_lookup_key end,
    current_period_end = case when p_patch ? 'current_period_end' then (p_patch->>'current_period_end')::timestamptz else a.current_period_end end,
    cancel_at_period_end = case when p_patch ? 'cancel_at_period_end' then coalesce((p_patch->>'cancel_at_period_end')::boolean, false) else a.cancel_at_period_end end,
    stripe_event_at = case when p_patch ? 'stripe_event_at' then (p_patch->>'stripe_event_at')::timestamptz else a.stripe_event_at end,
    updated_at = now()
  where a.id = p_account;
  if not found then raise exception 'unknown account' using errcode = 'P0002'; end if;
end $$;

create or replace function ops_api.billing_event_seen(p_event text)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from ops.billing_events e where e.id = p_event)
$$;

create or replace function ops_api.billing_mark_event(p_event text, p_type text)
returns void language sql set search_path = '' as $$
  insert into ops.billing_events (id, type) values (p_event, p_type) on conflict (id) do nothing
$$;

-- The project and its plan for a public key (screenshots are Pro). No account reads as Free.
create or replace function ops_api.project_plan(p_key text)
returns table (project_id uuid, plan text) language sql stable set search_path = '' as $$
  select p.id, coalesce(a.plan, 'free')
  from ops.projects p left join ops.accounts a on a.id = p.account_id
  where p.public_key = p_key
$$;

-- submit_report, and whether this call stored it (a retried report id is not new feedback).
create or replace function ops_api.submit_report_v2(p_key text, p_report jsonb, p_install text)
returns jsonb language plpgsql set search_path = '' as $$
declare pid uuid := ops_api.project_for(p_key); token text; inserted integer;
begin
  if pid is null then raise exception 'unknown key' using errcode = '28000'; end if;
  insert into ops.reports (project_id, id, install_id, kind, message, email, context, attachments, device, update_state)
  values (
    pid, p_report->>'id', p_install,
    coalesce(p_report->>'kind', 'bug'),
    p_report->>'message',
    nullif(p_report->>'email', ''),
    coalesce(p_report->'context', '{}'),
    coalesce(p_report->'attachments', '[]'),
    coalesce(p_report->'app', '{}'),
    p_report->'update'
  )
  on conflict (project_id, id) do nothing;
  get diagnostics inserted = row_count;
  select r.thread_token into token from ops.reports r where r.project_id = pid and r.id = p_report->>'id';
  return jsonb_build_object('token', token, 'created', inserted > 0, 'project_id', pid, 'report_id', p_report->>'id');
end $$;

-- thread_reply, returning which report it was on.
create or replace function ops_api.thread_reply_v2(p_key text, p_token text, p_body text)
returns jsonb language plpgsql set search_path = '' as $$
declare r ops.reports;
begin
  select rr.* into r from ops.reports rr join ops.projects p on p.id = rr.project_id
  where p.public_key = p_key and rr.thread_token = p_token;
  if r.id is null then raise exception 'unknown thread' using errcode = 'P0002'; end if;
  insert into ops.messages (project_id, report_id, author, body) values (r.project_id, r.id, 'user', p_body);
  update ops.reports set status = 'open'
  where project_id = r.project_id and id = r.id and status in ('replied', 'closed');
  return jsonb_build_object('project_id', r.project_id, 'report_id', r.id);
end $$;

-- Members of a project with their emails and saved preferences (null = default on).
-- SECURITY DEFINER: service_role has no SELECT on auth.users (checked on the live project);
-- execute stays service_role only (revoked from public/anon/authenticated below).
create or replace function ops_api.notification_project(p_project uuid)
returns table (project_name text, project_slug text, user_id uuid, email text, feedback boolean, replies boolean)
language sql stable security definer set search_path = '' as $$
  select p.name, p.slug, m.user_id, u.email::text, np.feedback, np.replies
  from ops.projects p
  join ops.members m on m.project_id = p.id
  join auth.users u on u.id = m.user_id
  left join ops.notification_preferences np on np.project_id = p.id and np.user_id = m.user_id
  where p.id = p_project
  order by m.created_at
$$;

-- The account owner's email and one of its projects (for the billing link).
create or replace function ops_api.notification_account(p_account uuid)
returns table (owner_id uuid, email text, project_slug text)
language sql stable security definer set search_path = '' as $$
  select a.owner_id, u.email::text,
    (select p.slug from ops.projects p where p.account_id = a.id order by p.created_at limit 1)
  from ops.accounts a join auth.users u on u.id = a.owner_id
  where a.id = p_account
$$;

-- ── grants ──────────────────────────────────────────────────────────────────────────────

revoke execute on all functions in schema ops from public, anon;
revoke execute on all functions in schema ops_api from public, anon, authenticated;
grant execute on function ops.can_read_account(uuid) to authenticated;   -- the accounts policy calls it
grant execute on function ops.my_account() to authenticated;
grant execute on function ops.account_usage(uuid) to authenticated;
grant execute on function ops.create_app(text, text, jsonb) to authenticated;
grant execute on function ops.create_project(text, text) to authenticated;
-- ensure_account, assign_project_account, check_app_limit and plan_app_limit are internal.
grant execute on all functions in schema ops_api to service_role;
grant execute on function ops.ensure_account(uuid) to service_role;
