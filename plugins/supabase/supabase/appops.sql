-- AppOps on your own Supabase project: manifests, feedback reports, reply threads, an ideas board.
-- Apply with `supabase db push` (copy into supabase/migrations/) or the SQL editor.
--
-- Security model: every table has RLS on and NO policies for anon/authenticated, so the public
-- API key cannot read or write them directly. The app only calls the SECURITY DEFINER functions
-- below. A reply thread is readable only with its random token, which only the reporter's device
-- holds. Read replies and answer them from the dashboard (Table editor) or with the service role.

create schema if not exists appops;

create table if not exists appops.manifests (
  app text primary key,
  manifest jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists appops.reports (
  id text primary key,                        -- the report id, also the idempotency key
  app text not null,
  kind text not null check (kind in ('bug', 'idea', 'question', 'praise')),
  message text not null check (char_length(message) between 1 and 8000),
  email text,
  context jsonb not null default '{}',
  attachments jsonb not null default '[]',
  device jsonb not null default '{}',         -- report.app: platform, version, build, os, locale
  update_state jsonb,                          -- report.update: outcome, ruleId, manifestVersion
  status text not null default 'new' check (status in ('new', 'open', 'replied', 'closed')),
  thread_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now()
);
create index if not exists reports_app_created on appops.reports (app, created_at desc);

create table if not exists appops.messages (
  id uuid primary key default gen_random_uuid(),
  report_id text not null references appops.reports (id) on delete cascade,
  author text not null check (author in ('user', 'team')),
  body text not null check (char_length(body) between 1 and 8000),
  created_at timestamptz not null default now()
);
create index if not exists messages_report on appops.messages (report_id, created_at);

create table if not exists appops.ideas (
  id uuid primary key default gen_random_uuid(),
  app text not null,
  title text not null check (char_length(title) between 1 and 200),
  body text,
  status text not null default 'open'
    check (status in ('open', 'planned', 'in_progress', 'shipped', 'closed')),
  shipped_in text,
  approved boolean not null default false,    -- proposals show after you approve them
  created_at timestamptz not null default now()
);

create table if not exists appops.votes (
  idea_id uuid not null references appops.ideas (id) on delete cascade,
  voter text not null,                         -- sha256 of the install id, never a person
  created_at timestamptz not null default now(),
  primary key (idea_id, voter)
);

alter table appops.manifests enable row level security;
alter table appops.reports enable row level security;
alter table appops.messages enable row level security;
alter table appops.ideas enable row level security;
alter table appops.votes enable row level security;

-- The manifest of one app. Public on purpose: it holds rules, not user data.
create or replace function public.appops_manifest(p_app text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select manifest from appops.manifests where app = p_app
$$;

-- Store a report (idempotent by id) and return its thread token.
create or replace function public.appops_submit_report(p_report jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare token text;
begin
  insert into appops.reports (id, app, kind, message, email, context, attachments, device, update_state)
  values (
    p_report->>'id',
    p_report->'app'->>'id',
    coalesce(p_report->>'kind', 'bug'),
    p_report->>'message',
    nullif(p_report->>'email', ''),
    coalesce(p_report->'context', '{}'),
    coalesce(p_report->'attachments', '[]'),
    coalesce(p_report->'app', '{}'),
    p_report->'update'
  )
  on conflict (id) do nothing;
  select thread_token into token from appops.reports where id = p_report->>'id';
  return token;
end $$;

create or replace function public.appops_thread_messages(p_token text)
returns table (id text, author text, body text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, 'user', r.message, r.created_at from appops.reports r where r.thread_token = p_token
  union all
  select m.id::text, m.author, m.body, m.created_at
  from appops.messages m join appops.reports r on r.id = m.report_id
  where r.thread_token = p_token
  order by 4
$$;

create or replace function public.appops_thread_reply(p_token text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare rid text;
begin
  select id into rid from appops.reports where thread_token = p_token;
  if rid is null then raise exception 'unknown thread'; end if;
  insert into appops.messages (report_id, author, body) values (rid, 'user', p_body);
  update appops.reports set status = 'open' where id = rid and status in ('replied', 'closed');
end $$;

-- Answer a report as the team (service role / dashboard only).
create or replace function appops.reply_as_team(p_report text, p_body text)
returns void language sql security definer set search_path = '' as $$
  insert into appops.messages (report_id, author, body) values (p_report, 'team', p_body);
  update appops.reports set status = 'replied' where id = p_report;
$$;

create or replace function public.appops_board_list(p_app text, p_voter text)
returns table (id uuid, title text, body text, status text, shipped_in text, votes bigint, voted boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.title, i.body, i.status, i.shipped_in,
         count(v.voter), coalesce(bool_or(v.voter = p_voter), false)
  from appops.ideas i left join appops.votes v on v.idea_id = i.id
  where i.app = p_app and i.approved and i.status <> 'closed'
  group by i.id order by count(v.voter) desc, i.created_at
$$;

create or replace function public.appops_board_vote(p_idea uuid, p_voter text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_on then
    insert into appops.votes (idea_id, voter) values (p_idea, p_voter) on conflict do nothing;
  else
    delete from appops.votes where idea_id = p_idea and voter = p_voter;
  end if;
end $$;

create or replace function public.appops_board_propose(p_app text, p_title text, p_body text, p_voter text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  insert into appops.ideas (app, title, body) values (p_app, p_title, p_body) returning id into new_id;
  insert into appops.votes (idea_id, voter) values (new_id, p_voter);
  return new_id;
end $$;

revoke all on function appops.reply_as_team(text, text) from public, anon, authenticated;
grant execute on function public.appops_manifest(text) to anon, authenticated;
grant execute on function public.appops_submit_report(jsonb) to anon, authenticated;
grant execute on function public.appops_thread_messages(text) to anon, authenticated;
grant execute on function public.appops_thread_reply(text, text) to anon, authenticated;
grant execute on function public.appops_board_list(text, text) to anon, authenticated;
grant execute on function public.appops_board_vote(uuid, text, boolean) to anon, authenticated;
grant execute on function public.appops_board_propose(text, text, text, text) to anon, authenticated;

-- Screenshots: a private bucket the app may only add to, under reports/.
insert into storage.buckets (id, name, public) values ('appops', 'appops', false)
on conflict (id) do nothing;
create policy "appops: app uploads report attachments" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'appops' and (storage.foldername(name))[1] = 'reports');
