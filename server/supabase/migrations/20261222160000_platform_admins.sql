-- Platform admins: people who run this AppOps instance. An admin counts as a member of every
-- project (read and write, like an owner) and can read the cross-project overview.
--
-- Keyed by email so an admin can be added before their first sign-in. It only applies to a
-- confirmed email (magic link sign-in confirms it), so signing up with someone's address does
-- not grant anything. Add one with:
--   insert into appops.admins (email) values ('someone@example.com');

create table appops.admins (
  email text primary key check (email = lower(email) and email like '%@%'),
  created_at timestamptz not null default now()
);
alter table appops.admins enable row level security;
-- No policies: only service_role and the security definer functions below read it.
grant all on appops.admins to service_role;

create or replace function appops.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join appops.admins a on a.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  )
$$;
grant execute on function appops.is_admin() to authenticated;

create or replace function appops.is_member(p_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from appops.members m where m.project_id = p_project and m.user_id = (select auth.uid())
  ) or appops.is_admin()
$$;

create or replace function appops.is_member_folder(p_folder text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from appops.members m
    where m.project_id::text = p_folder and m.user_id = (select auth.uid())
  ) or appops.is_admin()
$$;

-- One row per project with what an operator watches: reach, activity, feedback, update pressure.
create or replace function appops.admin_overview()
returns table (
  project_id uuid, slug text, name text, created_at timestamptz,
  members bigint, installs bigint, active_1d bigint, active_7d bigint, active_30d bigint,
  outdated_required bigint, outdated_recommended bigint, identified bigint, with_push bigint,
  last_check_in timestamptz, reports bigint, reports_new bigint, reports_7d bigint,
  last_report timestamptz, manifest_revision integer, manifest_published timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not appops.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return query
  select p.id, p.slug, p.name, p.created_at,
    (select count(*) from appops.members m where m.project_id = p.id),
    i.total, i.d1, i.d7, i.d30, i.required, i.recommended, i.identified, i.push, i.last_seen,
    r.total, r.fresh, r.week, r.last_at,
    mf.revision, mf.updated_at
  from appops.projects p
  cross join lateral (
    select count(*) total,
      count(*) filter (where x.last_seen_at > now() - interval '1 day') d1,
      count(*) filter (where x.last_seen_at > now() - interval '7 days') d7,
      count(*) filter (where x.last_seen_at > now() - interval '30 days') d30,
      count(*) filter (where x.update_outcome in ('required', 'block') and x.last_seen_at > now() - interval '30 days') required,
      count(*) filter (where x.update_outcome = 'recommended' and x.last_seen_at > now() - interval '30 days') recommended,
      count(*) filter (where x.user_id is not null) identified,
      count(*) filter (where x.push_token is not null) push,
      max(x.last_seen_at) last_seen
    from appops.installs x where x.project_id = p.id
  ) i
  cross join lateral (
    select count(*) total,
      count(*) filter (where y.status = 'new') fresh,
      count(*) filter (where y.created_at > now() - interval '7 days') week,
      max(y.created_at) last_at
    from appops.reports y where y.project_id = p.id
  ) r
  left join appops.manifests mf on mf.project_id = p.id
  order by i.d7 desc, p.created_at;
end $$;
grant execute on function appops.admin_overview() to authenticated;

-- Everyone who signed in to the dashboard, with their projects. Admins only.
create or replace function appops.admin_users()
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, is_admin boolean, projects text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not appops.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return query
  select u.id, u.email::text, u.created_at, u.last_sign_in_at,
    exists (select 1 from appops.admins a where a.email = lower(u.email)),
    coalesce((select array_agg(p.slug || ':' || m.role order by p.slug)
              from appops.members m join appops.projects p on p.id = m.project_id
              where m.user_id = u.id), '{}')
  from auth.users u
  order by u.last_sign_in_at desc nulls last;
end $$;
grant execute on function appops.admin_users() to authenticated;
