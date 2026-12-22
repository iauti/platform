-- Launch hardening.
--
-- 1. Function permissions. `is_admin`, `admin_overview` and `admin_users` were created without
--    revoking the default EXECUTE for PUBLIC, so `anon` could call them (the security advisor's
--    0028). anon has no usage on `ops`, so nothing leaked, but no function here is for anon:
--    revoke from PUBLIC/anon on every ops function and grant `authenticated` only what the
--    dashboard calls. Future functions in ops / ops_api start without PUBLIC execute.
-- 2. Every SECURITY DEFINER function `authenticated` may call checks inside (advisor 0029, reviewed):
--      is_admin, is_member, is_member_folder   answer for the caller only (auth.uid())
--      admin_overview, admin_users             raise unless is_admin()
--      project_members, version_breakdown,
--      daily_active                            filter on is_member(p_project)
--      publish_manifest, reply                 raise unless is_member(p_project)
--      create_project, create_app,
--      slug_available                          need a signed-in caller; creating makes them owner
--    Two fixes from the review: `p_days` is clamped to 1..366 (daily_active built a series of any
--    length before the membership filter applied), and a published manifest is capped at 256 KB.
-- 3. ops.admins: RLS on and no policy, on purpose (only definer functions and service_role read
--    it). An explicit deny-all policy says so and silences advisor 0008.
-- 4. Rate limits for the app API: fixed windows in ops.rate_limits, bumped by ops_api.rate_limit,
--    which the platform-api edge function calls (service role) before it writes anything.

-- ── 1. permissions ──────────────────────────────────────────────────────────────────────

revoke execute on all functions in schema ops from public, anon;
revoke execute on all functions in schema ops_api from public, anon, authenticated;

grant execute on function ops.is_admin() to authenticated;
grant execute on function ops.is_member(uuid) to authenticated;            -- RLS policies call it
grant execute on function ops.is_member_folder(text) to authenticated;     -- the storage policy calls it
grant execute on function ops.admin_overview() to authenticated;
grant execute on function ops.admin_users() to authenticated;
grant execute on function ops.project_members(uuid) to authenticated;
grant execute on function ops.version_breakdown(uuid, integer) to authenticated;
grant execute on function ops.daily_active(uuid, integer) to authenticated;
grant execute on function ops.publish_manifest(uuid, jsonb, integer) to authenticated;
grant execute on function ops.reply(uuid, text, text) to authenticated;
grant execute on function ops.create_project(text, text) to authenticated;
grant execute on function ops.create_app(text, text, jsonb) to authenticated;
grant execute on function ops.slug_available(text) to authenticated;
grant execute on all functions in schema ops_api to service_role;

alter default privileges in schema ops revoke execute on functions from public;
alter default privileges in schema ops_api revoke execute on functions from public;

-- ── 2. fixes from the review (same signatures, so grants stay) ──────────────────────────

create or replace function ops.daily_active(p_project uuid, p_days integer default 30)
returns table (day date, platform text, app_version text, installs bigint)
language sql stable security definer set search_path = '' as $$
  with days as (
    select d::date as day
    from generate_series(current_date - (least(greatest(coalesce(p_days, 30), 1), 366) - 1), current_date, interval '1 day') d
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
    and i.last_seen_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 366))
  group by 1, 2
  order by 1, max(i.last_seen_at) desc
$$;

create or replace function ops.publish_manifest(p_project uuid, p_manifest jsonb, p_expected_revision integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare next_rev integer; slug text;
begin
  if not ops.is_member(p_project) then raise exception 'not a member'; end if;
  if jsonb_typeof(p_manifest) <> 'object' or (p_manifest->>'schemaVersion') is distinct from '1' then
    raise exception 'not an IAUTI Platform v1 manifest';
  end if;
  if octet_length(p_manifest::text) > 262144 then raise exception 'the manifest is larger than 256 KB'; end if;
  select pr.slug into slug from ops.projects pr where pr.id = p_project;
  update ops.manifests
     set manifest = p_manifest || jsonb_build_object(
           'app', slug,
           'manifestVersion', p_expected_revision + 1,
           'publishedAt', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
         revision = revision + 1, updated_at = now(), updated_by = (select auth.uid())
   where project_id = p_project and revision = p_expected_revision
  returning revision into next_rev;
  if next_rev is null then raise exception 'someone published in the meantime; reload'; end if;
  insert into ops.manifest_history (project_id, revision, manifest, published_by)
  select p_project, next_rev, m.manifest, (select auth.uid()) from ops.manifests m where m.project_id = p_project;
  return next_rev;
end $$;

-- ── 3. ops.admins: deny everyone but definer functions and service_role ─────────────────

create policy "no direct access" on ops.admins
  for all to anon, authenticated using (false) with check (false);

-- ── 4. rate limits ──────────────────────────────────────────────────────────────────────

-- One row per bucket and window. Buckets name a route and who it counts: the project key, an
-- install id, a thread, or a salted hash of the client IP (never the address itself). Rows older
-- than a day are swept by rate_limit itself.
create table ops.rate_limits (
  bucket text not null check (char_length(bucket) <= 200),
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, window_start)
);
create index rate_limits_window on ops.rate_limits (window_start);
alter table ops.rate_limits enable row level security;
create policy "no direct access" on ops.rate_limits
  for all to anon, authenticated using (false) with check (false);
revoke all on ops.rate_limits from public, anon, authenticated;
grant all on ops.rate_limits to service_role;

-- Count one request against each check (`[{ bucket, limit, window }]`, window in seconds) and
-- return the seconds until the fullest exceeded window ends, or null when all are within limit.
-- An unknown key raises 28000 (HTTP 401) before anything is counted.
create or replace function ops_api.rate_limit(p_key text, p_checks jsonb)
returns integer language plpgsql set search_path = '' as $$
declare
  c jsonb; w integer; lim integer; start timestamptz; n integer; wait integer; worst integer;
begin
  if ops_api.project_for(p_key) is null then raise exception 'unknown key' using errcode = '28000'; end if;
  if jsonb_typeof(p_checks) <> 'array' or jsonb_array_length(p_checks) > 8 then
    raise exception 'checks must be an array of at most 8' using errcode = '22023';
  end if;
  for c in select value from jsonb_array_elements(p_checks) loop
    w := greatest(coalesce((c->>'window')::integer, 3600), 1);
    lim := greatest(coalesce((c->>'limit')::integer, 1), 1);
    start := to_timestamp(floor(extract(epoch from now()) / w) * w);
    insert into ops.rate_limits as r (bucket, window_start) values (c->>'bucket', start)
    on conflict (bucket, window_start) do update set hits = r.hits + 1
    returning r.hits into n;
    if n > lim then
      wait := greatest(1, ceil(extract(epoch from (start + make_interval(secs => w) - now())))::integer);
      worst := greatest(coalesce(worst, 0), wait);
    end if;
  end loop;
  if random() < 0.01 then
    delete from ops.rate_limits where window_start < now() - interval '1 day';
  end if;
  return worst;
end $$;

revoke all on function ops_api.rate_limit(text, jsonb) from public, anon, authenticated;
grant execute on function ops_api.rate_limit(text, jsonb) to service_role;
