-- The plan's history window, enforced by the database.
--
-- Free shows 30 days of feedback and version history, Pro 365 (PLANS[plan].limits.historyDays in
-- packages/billing). Until now only the dashboard filtered; a member calling PostgREST directly
-- could read everything. Now:
--   1. ops.plan_history_days mirrors the catalogue (checked by packages/billing/test/sql-mirror.test.ts),
--      ops.history_since(project) is the oldest timestamp a member may read for a project.
--      Platform admins (operators) are not limited.
--   2. RLS on reports, messages (by created_at), installs (by last_seen_at) and install_days (by
--      day) only lets rows inside the window through. Older rows are kept, not deleted: an
--      upgrade to Pro shows them again.
--   3. version_breakdown and daily_active clamp p_days to the window.
-- The app API (service role, the user's own thread) is not affected.

-- ── 1. the window ───────────────────────────────────────────────────────────────────────

-- Mirror of PLANS[plan].limits.historyDays. Change both together.
create or replace function ops.plan_history_days(p_plan text)
returns integer language sql immutable set search_path = '' as $$
  select case p_plan when 'pro' then 365 else 30 end
$$;

-- Days of history the caller may read for a project (an admin: everything; no project: none).
create or replace function ops.history_days(p_project uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select case when ops.is_admin() then 36500 else (
    select ops.plan_history_days(coalesce(a.plan, 'free'))
    from ops.projects p left join ops.accounts a on a.id = p.account_id
    where p.id = p_project
  ) end
$$;

create or replace function ops.history_since(p_project uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when ops.is_admin() then '-infinity'::timestamptz
    else now() - make_interval(days => coalesce(ops.history_days(p_project), 0)) end
$$;

-- ── 2. RLS ──────────────────────────────────────────────────────────────────────────────

drop policy "members read reports" on ops.reports;
create policy "members read reports" on ops.reports
  for select to authenticated using (ops.is_member(project_id) and created_at >= ops.history_since(project_id));

drop policy "members triage reports" on ops.reports;
create policy "members triage reports" on ops.reports
  for update to authenticated
  using (ops.is_member(project_id) and created_at >= ops.history_since(project_id))
  with check (ops.is_member(project_id));

drop policy "members read messages" on ops.messages;
create policy "members read messages" on ops.messages
  for select to authenticated using (ops.is_member(project_id) and created_at >= ops.history_since(project_id));

drop policy "members read installs" on ops.installs;
create policy "members read installs" on ops.installs
  for select to authenticated using (ops.is_member(project_id) and last_seen_at >= ops.history_since(project_id));

drop policy "members read install days" on ops.install_days;
create policy "members read install days" on ops.install_days
  for select to authenticated using (ops.is_member(project_id) and day >= ops.history_since(project_id)::date);

-- ── 3. the RPCs (same signatures, so grants stay) ──────────────────────────────────────

create or replace function ops.daily_active(p_project uuid, p_days integer default 30)
returns table (day date, platform text, app_version text, installs bigint)
language sql stable security definer set search_path = '' as $$
  with days as (
    select d::date as day
    from generate_series(
      current_date - (least(greatest(coalesce(p_days, 30), 1), 366, coalesce(ops.history_days(p_project), 0)) - 1),
      current_date, interval '1 day') d
    where ops.is_member(p_project)
  ), active as (
    select d.day, i.install_id
    from days d
    join ops.installs i
      on i.project_id = p_project and i.first_seen_at::date <= d.day and i.last_seen_at::date >= d.day
  )
  select a.day, coalesce(v.platform, i.platform), coalesce(v.app_version, i.app_version), count(*)
  from active a
  join ops.installs i on i.project_id = p_project and i.install_id = a.install_id
  left join lateral (
    select x.platform, x.app_version from ops.install_days x
    where x.project_id = p_project and x.install_id = a.install_id and x.day <= a.day
    order by x.day desc limit 1
  ) v on true
  where ops.is_member(p_project)
  group by 1, 2, 3
  order by 1
$$;

create or replace function ops.version_breakdown(p_project uuid, p_days integer default 30)
returns table (
  platform text, app_version text, installs bigint, identified bigint, with_push bigint,
  recommended bigint, required bigint, last_seen_at timestamptz
) language sql stable security definer set search_path = '' as $$
  select i.platform, i.app_version, count(*),
         count(*) filter (where i.user_id is not null),
         count(*) filter (where i.push_token is not null),
         count(*) filter (where i.update_outcome = 'recommended'),
         count(*) filter (where i.update_outcome in ('required', 'block')),
         max(i.last_seen_at)
  from ops.installs i
  where ops.is_member(p_project) and i.project_id = p_project
    and i.last_seen_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 366, coalesce(ops.history_days(p_project), 0)))
  group by 1, 2
  order by 1, max(i.last_seen_at) desc
$$;

revoke execute on function ops.plan_history_days(text) from public, anon, authenticated;
grant execute on function ops.history_days(uuid) to authenticated;    -- RLS policies call these
grant execute on function ops.history_since(uuid) to authenticated;
