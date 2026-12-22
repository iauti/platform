-- Dashboard v0 follow-ups.
--
-- 1. Member emails for the Settings page and manifest history (auth.users is not readable by
--    `authenticated`, so the dashboard can only show user ids today).
-- 2. Per-day version history for the Versions chart. `daily_active` today counts an install under
--    its *current* version for every day it was active, so an install that moved 1.5 → 2.0
--    yesterday shows as 2.0 for its whole life, and the "new version first appears" markers land
--    on the install's first_seen day, not on the release day. A small daily table fixes both.
-- 3. publish_manifest bumps manifestVersion and sets publishedAt itself (spec §1 says
--    manifestVersion increases on every publish). The dashboard does this client-side for now;
--    doing it here keeps other publishers (CLI, CI) honest too.

-- ── 1. members with emails ──────────────────────────────────────────────────────────────

create or replace function appops.project_members(p_project uuid)
returns table (user_id uuid, email text, role text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.user_id, u.email::text, m.role, m.created_at
  from appops.members m join auth.users u on u.id = m.user_id
  where appops.is_member(p_project) and m.project_id = p_project
  order by m.created_at
$$;
revoke all on function appops.project_members(uuid) from public, anon;
grant execute on function appops.project_members(uuid) to authenticated;

-- ── 2. per-day version history ──────────────────────────────────────────────────────────

create table appops.install_days (
  project_id uuid not null references appops.projects (id) on delete cascade,
  install_id text not null,
  day date not null,
  platform text not null,
  app_version text not null,
  primary key (project_id, install_id, day)
);
create index install_days_project_day on appops.install_days (project_id, day);
alter table appops.install_days enable row level security;
create policy "members read install days" on appops.install_days
  for select to authenticated using (appops.is_member(project_id));
grant select on appops.install_days to authenticated;
grant all on appops.install_days to service_role;

-- Called at the end of appops_api.check_in (redefined below). The last version seen on a day wins.
create or replace function appops_api.record_day(p_project uuid, p_install text, p_platform text, p_version text)
returns void language sql set search_path = '' as $$
  insert into appops.install_days (project_id, install_id, day, platform, app_version)
  values (p_project, p_install, current_date, p_platform, p_version)
  on conflict (project_id, install_id, day) do update
    set platform = excluded.platform, app_version = excluded.app_version
$$;
revoke all on function appops_api.record_day(uuid, text, text, text) from public, anon, authenticated;
grant execute on function appops_api.record_day(uuid, text, text, text) to service_role;

-- Same signature and columns as today, so the dashboard needs no change. Days with no check-in
-- carry the install's last known version forward until its last_seen day.
create or replace function appops.daily_active(p_project uuid, p_days integer default 30)
returns table (day date, platform text, app_version text, installs bigint)
language sql stable security definer set search_path = '' as $$
  with days as (
    select d::date as day from generate_series(current_date - (p_days - 1), current_date, interval '1 day') d
  ), active as (
    select d.day, i.install_id
    from days d
    join appops.installs i
      on i.project_id = p_project and i.first_seen_at::date <= d.day and i.last_seen_at::date >= d.day
  )
  select a.day, coalesce(v.platform, i.platform), coalesce(v.app_version, i.app_version), count(*)
  from active a
  join appops.installs i on i.project_id = p_project and i.install_id = a.install_id
  left join lateral (
    select x.platform, x.app_version from appops.install_days x
    where x.project_id = p_project and x.install_id = a.install_id and x.day <= a.day
    order by x.day desc limit 1
  ) v on true
  where appops.is_member(p_project)
  group by 1, 2, 3
  order by 1
$$;

-- ── 3. publish_manifest stamps manifestVersion and publishedAt ───────────────────────────

create or replace function appops.publish_manifest(p_project uuid, p_manifest jsonb, p_expected_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare next_rev integer; slug text;
begin
  if not appops.is_member(p_project) then raise exception 'not a member'; end if;
  if jsonb_typeof(p_manifest) <> 'object' or (p_manifest->>'schemaVersion') is distinct from '1' then
    raise exception 'not an AppOps v1 manifest';
  end if;
  select pr.slug into slug from appops.projects pr where pr.id = p_project;
  update appops.manifests
     set manifest = p_manifest || jsonb_build_object(
           'app', slug,
           'manifestVersion', p_expected_revision + 1,
           'publishedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
         revision = revision + 1, updated_at = now(), updated_by = (select auth.uid())
   where project_id = p_project and revision = p_expected_revision
  returning revision into next_rev;
  if next_rev is null then raise exception 'someone published in the meantime; reload'; end if;
  insert into appops.manifest_history (project_id, revision, manifest, published_by)
  select p_project, next_rev, m.manifest, (select auth.uid()) from appops.manifests m where m.project_id = p_project;
  return next_rev;
end $$;

-- ── check_in records the day ─────────────────────────────────────────────────────────────

create or replace function appops_api.check_in(p_key text, p_snapshot jsonb)
returns void language plpgsql set search_path = '' as $$
declare pid uuid := appops_api.project_for(p_key); app jsonb := p_snapshot->'app'; ident jsonb := p_snapshot->'identity';
begin
  if pid is null then raise exception 'unknown key' using errcode = '28000'; end if;
  insert into appops.installs as i (
    project_id, install_id, platform, app_version, build, os_version, locale, region, install_source,
    sessions, update_outcome, update_target, update_rule, user_id, traits, push_token, first_seen_at, last_seen_at
  ) values (
    pid,
    p_snapshot->>'installId',
    coalesce(app->>'platform', 'unknown'),
    coalesce(app->>'version', '0.0.0'),
    (app->>'build')::integer,
    app->>'osVersion', app->>'locale', app->>'region', app->>'installSource',
    coalesce((p_snapshot->>'sessions')::integer, 1),
    p_snapshot->'update'->>'outcome', p_snapshot->'update'->>'target', p_snapshot->'update'->>'ruleId',
    ident->>'userId',
    coalesce(ident->'traits', '{}'),
    ident->>'pushToken',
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
    user_id = excluded.user_id, traits = excluded.traits, push_token = excluded.push_token,
    last_seen_at = now();
  perform appops_api.record_day(pid, p_snapshot->>'installId', coalesce(app->>'platform', 'unknown'), coalesce(app->>'version', '0.0.0'));
end $$;
