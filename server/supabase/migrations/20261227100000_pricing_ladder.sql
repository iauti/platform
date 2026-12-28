-- Indie and Studio next to Free and Pro (packages/billing/src/plans.ts).
--
--   Indie:  3 apps, 5,000 monthly active installs, 90 days of history, screenshots, IAUTI Cloud
--           push, owner only.
--   Studio: like Pro with 100,000 monthly active installs.
--
-- 1. The plan columns accept the new ids.
-- 2. The plan mirrors (checked by packages/billing/test/sql-mirror.test.ts) know them.
-- 3. The app-limit hint no longer names Pro (Indie or Pro is the next step, by plan).

-- ── 1. plan columns ─────────────────────────────────────────────────────────────────────

alter table ops.accounts drop constraint accounts_plan_check;
alter table ops.accounts add constraint accounts_plan_check check (plan in ('free', 'indie', 'pro', 'studio'));

alter table ops.withdrawals drop constraint withdrawals_plan_check;
alter table ops.withdrawals add constraint withdrawals_plan_check check (plan in ('free', 'indie', 'pro', 'studio'));

-- ── 2. mirrors of PLANS[plan].limits. Change both together. ─────────────────────────────

create or replace function ops.plan_app_limit(p_plan text)
returns integer language sql immutable set search_path = '' as $$
  select case p_plan when 'indie' then 3 when 'pro' then null when 'studio' then null else 1 end
$$;

create or replace function ops.plan_history_days(p_plan text)
returns integer language sql immutable set search_path = '' as $$
  select case p_plan when 'indie' then 90 when 'pro' then 365 when 'studio' then 365 else 30 end
$$;

create or replace function ops.plan_team_members(p_plan text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_plan when 'indie' then false when 'pro' then true when 'studio' then true else false end
$$;

create or replace function ops.plan_cloud_push(p_plan text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_plan when 'indie' then true when 'pro' then true when 'studio' then true else false end
$$;

-- ── 3. the app limit's hint ─────────────────────────────────────────────────────────────

create or replace function ops.check_app_limit(p_account uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare lim integer; owned integer; plan_name text;
begin
  if ops.is_admin() then return; end if;
  select a.plan into plan_name from ops.accounts a where a.id = p_account for update;
  lim := ops.plan_app_limit(coalesce(plan_name, 'free'));
  if lim is null then return; end if;
  select count(*) into owned from ops.projects p where p.account_id = p_account;
  if owned >= lim then
    raise exception 'app_limit: the % plan includes % app(s)', initcap(coalesce(plan_name, 'free')), lim
      using errcode = 'PT402', hint = 'Upgrade your plan to add more apps.';
  end if;
end $$;

revoke execute on function ops.check_app_limit(uuid) from public, anon, authenticated;
