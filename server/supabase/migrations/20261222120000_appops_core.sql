-- AppOps server: the same schema for the hosted cloud and for self-hosting.
--
-- Two schemas:
--   appops      tables and the dashboard's functions. Exposed to PostgREST for signed-in team
--               members only: RLS lets a member see the projects they belong to. `anon` has no
--               usage on it at all.
--   appops_api  what apps call, through the appops-api edge function (service role). Exposed to
--               PostgREST so the function can call it, but only service_role may execute anything.
--               Every function takes the project's public key and resolves the project itself.
--
-- Nothing here stores report text in logs, and installs are counted by a random install id the
-- SDK makes; a user id, traits or a push token only arrive when the app calls identify().

create extension if not exists pgcrypto with schema extensions;

create schema if not exists appops;
create schema if not exists appops_api;

revoke all on schema appops from public, anon;
revoke all on schema appops_api from public, anon, authenticated;
grant usage on schema appops to authenticated, service_role;
grant usage on schema appops_api to service_role;

-- ── projects and members ────────────────────────────────────────────────────────────────

create table appops.projects (
  id uuid primary key default gen_random_uuid(),
  -- The manifest's `app` id, unique per project. Apps send it as `app.id`.
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name text not null check (char_length(name) between 1 and 120),
  -- Public: it ships inside the app, like a Sentry DSN. It can only read the manifest and add data.
  public_key text not null unique default 'aop_' || encode(extensions.gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now()
);

create table appops.members (
  project_id uuid not null references appops.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index members_user on appops.members (user_id);

create or replace function appops.is_member(p_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from appops.members m where m.project_id = p_project and m.user_id = (select auth.uid())
  )
$$;

-- For storage paths `<project id>/...`: compares as text, so other folders never fail a uuid cast.
create or replace function appops.is_member_folder(p_folder text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from appops.members m
    where m.project_id::text = p_folder and m.user_id = (select auth.uid())
  )
$$;

-- ── manifest (one live document per project, with history) ─────────────────────────────

create table appops.manifests (
  project_id uuid primary key references appops.projects (id) on delete cascade,
  manifest jsonb not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

create table appops.manifest_history (
  id bigint generated always as identity primary key,
  project_id uuid not null references appops.projects (id) on delete cascade,
  revision integer not null,
  manifest jsonb not null,
  published_at timestamptz not null default now(),
  published_by uuid references auth.users (id) on delete set null
);
create index manifest_history_project on appops.manifest_history (project_id, revision desc);

-- ── installs (presence check-ins) ─────────────────────────────────────────────────────

create table appops.installs (
  project_id uuid not null references appops.projects (id) on delete cascade,
  install_id text not null check (char_length(install_id) between 8 and 64),
  platform text not null,
  app_version text not null,
  build integer,
  os_version text,
  locale text,
  region text,
  install_source text,
  sessions integer not null default 1,
  update_outcome text,             -- none | notice | recommended | required | block
  update_target text,
  update_rule text,
  user_id text,                    -- only after identify()
  traits jsonb not null default '{}',
  push_token text,                 -- only after identify({ pushToken })
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (project_id, install_id)
);
create index installs_seen on appops.installs (project_id, last_seen_at desc);
create index installs_version on appops.installs (project_id, platform, app_version);
create index installs_user on appops.installs (project_id, user_id) where user_id is not null;

-- ── feedback ──────────────────────────────────────────────────────────────────────────

create table appops.reports (
  project_id uuid not null references appops.projects (id) on delete cascade,
  id text not null check (char_length(id) between 8 and 64),  -- the SDK's report id = idempotency key
  install_id text,
  kind text not null check (kind in ('bug', 'idea', 'question', 'praise')),
  message text not null check (char_length(message) between 1 and 8000),
  email text check (email is null or char_length(email) <= 320),
  context jsonb not null default '{}',
  attachments jsonb not null default '[]',
  device jsonb not null default '{}',
  update_state jsonb,
  status text not null default 'new' check (status in ('new', 'open', 'replied', 'closed')),
  thread_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now(),
  primary key (project_id, id)
);
create index reports_inbox on appops.reports (project_id, status, created_at desc);

create table appops.messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  report_id text not null,
  author text not null check (author in ('user', 'team')),
  body text not null check (char_length(body) between 1 and 8000),
  author_user uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (project_id, report_id) references appops.reports (project_id, id) on delete cascade
);
create index messages_report on appops.messages (project_id, report_id, created_at);

-- ── RLS: members read their projects; nothing for anon ────────────────────────────────

alter table appops.projects enable row level security;
alter table appops.members enable row level security;
alter table appops.manifests enable row level security;
alter table appops.manifest_history enable row level security;
alter table appops.installs enable row level security;
alter table appops.reports enable row level security;
alter table appops.messages enable row level security;

create policy "members read projects" on appops.projects
  for select to authenticated using (appops.is_member(id));
create policy "owners rename projects" on appops.projects
  for update to authenticated using (appops.is_member(id)) with check (appops.is_member(id));
create policy "members read members" on appops.members
  for select to authenticated using (appops.is_member(project_id));
create policy "members read manifest" on appops.manifests
  for select to authenticated using (appops.is_member(project_id));
create policy "members read manifest history" on appops.manifest_history
  for select to authenticated using (appops.is_member(project_id));
create policy "members read installs" on appops.installs
  for select to authenticated using (appops.is_member(project_id));
create policy "members read reports" on appops.reports
  for select to authenticated using (appops.is_member(project_id));
create policy "members triage reports" on appops.reports
  for update to authenticated using (appops.is_member(project_id)) with check (appops.is_member(project_id));
create policy "members read messages" on appops.messages
  for select to authenticated using (appops.is_member(project_id));

grant select on all tables in schema appops to authenticated;
grant update (name) on appops.projects to authenticated;
grant update (status) on appops.reports to authenticated;
grant all on all tables in schema appops to service_role;

-- ── dashboard functions (authenticated, membership checked inside) ────────────────────

create or replace function appops.create_project(p_slug text, p_name text)
returns appops.projects language plpgsql security definer set search_path = '' as $$
declare p appops.projects;
begin
  if (select auth.uid()) is null then raise exception 'sign in first'; end if;
  insert into appops.projects (slug, name) values (p_slug, p_name) returning * into p;
  insert into appops.members (project_id, user_id, role) values (p.id, (select auth.uid()), 'owner');
  insert into appops.manifests (project_id, manifest)
  values (p.id, jsonb_build_object('schemaVersion', 1, 'app', p_slug, 'manifestVersion', 1, 'platforms', '{}'::jsonb));
  insert into appops.manifest_history (project_id, revision, manifest, published_by)
  select p.id, 1, m.manifest, (select auth.uid()) from appops.manifests m where m.project_id = p.id;
  return p;
end $$;

-- Publish a new manifest. The SDK validates leniently; here we only check the envelope.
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
     set manifest = p_manifest || jsonb_build_object('app', slug),
         revision = revision + 1, updated_at = now(), updated_by = (select auth.uid())
   where project_id = p_project and revision = p_expected_revision
  returning revision into next_rev;
  if next_rev is null then raise exception 'someone published in the meantime; reload'; end if;
  insert into appops.manifest_history (project_id, revision, manifest, published_by)
  select p_project, next_rev, m.manifest, (select auth.uid()) from appops.manifests m where m.project_id = p_project;
  return next_rev;
end $$;

create or replace function appops.reply(p_project uuid, p_report text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not appops.is_member(p_project) then raise exception 'not a member'; end if;
  insert into appops.messages (project_id, report_id, author, body, author_user)
  values (p_project, p_report, 'team', p_body, (select auth.uid()));
  update appops.reports set status = 'replied' where project_id = p_project and id = p_report;
end $$;

-- Installs seen in the window, per platform and version, with how many are behind.
create or replace function appops.version_breakdown(p_project uuid, p_days integer default 30)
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
  from appops.installs i
  where appops.is_member(p_project) and i.project_id = p_project
    and i.last_seen_at > now() - make_interval(days => p_days)
  group by 1, 2
  order by 1, max(i.last_seen_at) desc
$$;

-- Active installs per day and version (from last_seen; a day counts installs seen that day or later).
create or replace function appops.daily_active(p_project uuid, p_days integer default 30)
returns table (day date, platform text, app_version text, installs bigint)
language sql stable security definer set search_path = '' as $$
  select d::date, i.platform, i.app_version, count(*)
  from generate_series(current_date - (p_days - 1), current_date, interval '1 day') d
  join appops.installs i
    on i.project_id = p_project and i.first_seen_at::date <= d::date and i.last_seen_at::date >= d::date
  where appops.is_member(p_project)
  group by 1, 2, 3
  order by 1
$$;

revoke all on all functions in schema appops from public, anon;
grant execute on function appops.is_member(uuid) to authenticated;
grant execute on function appops.is_member_folder(text) to authenticated;
grant execute on function appops.create_project(text, text) to authenticated;
grant execute on function appops.publish_manifest(uuid, jsonb, integer) to authenticated;
grant execute on function appops.reply(uuid, text, text) to authenticated;
grant execute on function appops.version_breakdown(uuid, integer) to authenticated;
grant execute on function appops.daily_active(uuid, integer) to authenticated;

-- ── app API (service role via the edge function) ──────────────────────────────────────

create or replace function appops_api.project_for(p_key text)
returns uuid language sql stable set search_path = '' as $$
  select id from appops.projects where public_key = p_key
$$;

create or replace function appops_api.manifest(p_key text)
returns table (manifest jsonb, revision integer, updated_at timestamptz)
language sql stable set search_path = '' as $$
  select m.manifest, m.revision, m.updated_at
  from appops.manifests m join appops.projects p on p.id = m.project_id
  where p.public_key = p_key
$$;

-- A presence check-in (PresenceSnapshot). Upsert by install id; identity fields only overwrite
-- when present in the snapshot, and an explicit sign-out (no identity) clears them.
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
end $$;

create or replace function appops_api.submit_report(p_key text, p_report jsonb, p_install text)
returns text language plpgsql set search_path = '' as $$
declare pid uuid := appops_api.project_for(p_key); token text;
begin
  if pid is null then raise exception 'unknown key' using errcode = '28000'; end if;
  insert into appops.reports (project_id, id, install_id, kind, message, email, context, attachments, device, update_state)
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
  select thread_token into token from appops.reports where project_id = pid and id = p_report->>'id';
  return token;
end $$;

create or replace function appops_api.thread(p_key text, p_token text)
returns table (id text, author text, body text, created_at timestamptz)
language sql stable set search_path = '' as $$
  select r.id, 'user', r.message, r.created_at
  from appops.reports r join appops.projects p on p.id = r.project_id
  where p.public_key = p_key and r.thread_token = p_token
  union all
  select m.id::text, m.author, m.body, m.created_at
  from appops.messages m
  join appops.reports r on r.project_id = m.project_id and r.id = m.report_id
  join appops.projects p on p.id = r.project_id
  where p.public_key = p_key and r.thread_token = p_token
  order by 4
$$;

create or replace function appops_api.thread_reply(p_key text, p_token text, p_body text)
returns void language plpgsql set search_path = '' as $$
declare r appops.reports;
begin
  select rr.* into r from appops.reports rr join appops.projects p on p.id = rr.project_id
  where p.public_key = p_key and rr.thread_token = p_token;
  if r.id is null then raise exception 'unknown thread' using errcode = 'P0002'; end if;
  insert into appops.messages (project_id, report_id, author, body) values (r.project_id, r.id, 'user', p_body);
  update appops.reports set status = 'open'
  where project_id = r.project_id and id = r.id and status in ('replied', 'closed');
end $$;

revoke all on all functions in schema appops_api from public, anon, authenticated;
grant execute on all functions in schema appops_api to service_role;

-- ── attachments: private bucket, written only by the edge function ────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('appops-attachments', 'appops-attachments', false, 5242880, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "appops: members read their attachments" on storage.objects
  for select to authenticated
  using (bucket_id = 'appops-attachments' and appops.is_member_folder((storage.foldername(name))[1]));
