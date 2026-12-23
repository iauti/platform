-- Team invites: an owner invites someone by email to one project.
--
-- 1. ops.plan_team_members mirrors PLANS[plan].limits.teamMembers (packages/billing, checked by
--    sql-mirror.test.ts): Free is owner only, Pro may add members. Platform admins are not limited.
-- 2. ops.invites: one row per invite. The token goes out in the mail once and only its SHA-256 is
--    stored. An invite is pending until accepted, revoked or expired (7 days). One pending invite
--    per project and address: inviting again replaces it (a new token and mail). At most 25 pending
--    per project. Owners read their projects' invites (never the hash); nobody writes the table
--    directly.
-- 3. ops_api.team_create_invite (service role, the `team` edge function, which verified the
--    caller's JWT and passes the user id) creates it and returns the token for the mail;
--    ops_api.invite_mail gives what the mail says.
-- 4. Dashboard functions (authenticated, checked inside): invite_preview and accept_invite by token
--    for the signed-in invitee, whose confirmed email must be the invited one (a token alone is not
--    enough); revoke_invite for owners; remove_member for owners, or a member leaving. The last
--    owner cannot be removed. Accepting checks the plan again (it may have changed since).

-- ── 1. plan ─────────────────────────────────────────────────────────────────────────────

-- Mirror of PLANS[plan].limits.teamMembers. Change both together.
create or replace function ops.plan_team_members(p_plan text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_plan when 'pro' then true else false end
$$;

create or replace function ops.is_admin_user(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join ops.admins a on a.email = lower(u.email)
    where u.id = p_user and u.email_confirmed_at is not null
  )
$$;

create or replace function ops.is_owner_user(p_project uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from ops.members m where m.project_id = p_project and m.user_id = p_user and m.role = 'owner')
      or ops.is_admin_user(p_user)
$$;

create or replace function ops.is_owner(p_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select ops.is_owner_user(p_project, (select auth.uid()))
$$;

-- Raises PT402 when the project's account may not have members besides the owner.
create or replace function ops.check_team_members(p_project uuid, p_user uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare plan_name text;
begin
  if ops.is_admin_user(p_user) then return; end if;
  select a.plan into plan_name from ops.projects p left join ops.accounts a on a.id = p.account_id where p.id = p_project;
  if not ops.plan_team_members(coalesce(plan_name, 'free')) then
    raise exception 'team_members: the % plan has no team members', initcap(coalesce(plan_name, 'free'))
      using errcode = 'PT402', hint = 'Upgrade to Pro to invite your team.';
  end if;
end $$;

-- ── 2. invites ──────────────────────────────────────────────────────────────────────────

create table ops.invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references ops.projects (id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) <= 320 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  token_hash text not null unique,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz
);
create unique index invites_pending on ops.invites (project_id, email) where accepted_at is null and revoked_at is null;
create index invites_project on ops.invites (project_id, created_at desc);

alter table ops.invites enable row level security;
create policy "owners read invites" on ops.invites
  for select to authenticated using (ops.is_owner(project_id));
revoke all on ops.invites from public, anon, authenticated;
grant select (id, project_id, email, invited_by, created_at, expires_at, accepted_at, revoked_at) on ops.invites to authenticated;
grant all on ops.invites to service_role;

create or replace function ops.invite_token_hash(p_token text)
returns text language sql immutable set search_path = '' as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex')
$$;

-- ── 3. creating one (service role) ──────────────────────────────────────────────────────

create or replace function ops_api.team_create_invite(p_user uuid, p_project uuid, p_email text)
returns table (invite_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare addr text := lower(trim(coalesce(p_email, ''))); tok text; inv ops.invites;
begin
  if p_user is null or not ops.is_owner_user(p_project, p_user) then
    raise exception 'only an owner of this app can invite' using errcode = 'PT403';
  end if;
  if addr !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or char_length(addr) > 320 then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  perform ops.check_team_members(p_project, p_user);
  if exists (select 1 from ops.members m join auth.users u on u.id = m.user_id where m.project_id = p_project and lower(u.email) = addr) then
    raise exception 'already a member' using errcode = 'PT409';
  end if;
  update ops.invites i set revoked_at = now()
   where i.project_id = p_project and i.email = addr and i.accepted_at is null and i.revoked_at is null;
  if (select count(*) from ops.invites i where i.project_id = p_project and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()) >= 25 then
    raise exception 'too many pending invites' using errcode = 'PT429';
  end if;
  tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into ops.invites (project_id, email, token_hash, invited_by)
  values (p_project, addr, ops.invite_token_hash(tok), p_user)
  returning * into inv;
  return query select inv.id, tok, inv.expires_at;
end $$;

-- What the invite mail says: the address, the app and who invited.
create or replace function ops_api.invite_mail(p_invite uuid)
returns table (email text, project_name text, project_slug text, inviter_email text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.email, p.name, p.slug, u.email::text, i.expires_at
  from ops.invites i
  join ops.projects p on p.id = i.project_id
  left join auth.users u on u.id = i.invited_by
  where i.id = p_invite and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
$$;

-- ── 4. dashboard functions ──────────────────────────────────────────────────────────────

-- The invite behind a token, for the signed-in user who opened the link. Empty for an unknown token.
create or replace function ops.invite_preview(p_token text)
returns table (project_name text, project_slug text, email text, state text, email_matches boolean, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.name, p.slug, i.email,
    case when i.accepted_at is not null then 'accepted'
         when i.revoked_at is not null then 'revoked'
         when i.expires_at <= now() then 'expired'
         else 'pending' end,
    exists (select 1 from auth.users u where u.id = (select auth.uid()) and lower(u.email) = i.email and u.email_confirmed_at is not null),
    i.expires_at
  from ops.invites i join ops.projects p on p.id = i.project_id
  where (select auth.uid()) is not null and i.token_hash = ops.invite_token_hash(p_token)
$$;

-- Joins the project as a member. Returns its slug.
create or replace function ops.accept_invite(p_token text)
returns text language plpgsql security definer set search_path = '' as $$
declare inv ops.invites; me uuid := (select auth.uid()); slug text;
begin
  if me is null then raise exception 'sign in first' using errcode = '28000'; end if;
  select * into inv from ops.invites i where i.token_hash = ops.invite_token_hash(p_token) for update;
  if inv.id is null then raise exception 'invite not found' using errcode = 'PT404'; end if;
  select p.slug into slug from ops.projects p where p.id = inv.project_id;
  if inv.accepted_at is not null then
    if inv.accepted_by = me then return slug; end if;
    raise exception 'invite already used' using errcode = 'PT410';
  end if;
  if inv.revoked_at is not null or inv.expires_at <= now() then
    raise exception 'invite expired' using errcode = 'PT410';
  end if;
  if not exists (select 1 from auth.users u where u.id = me and lower(u.email) = inv.email and u.email_confirmed_at is not null) then
    raise exception 'this invite is for another email address' using errcode = 'PT403';
  end if;
  perform ops.check_team_members(inv.project_id, inv.invited_by);
  insert into ops.members (project_id, user_id, role) values (inv.project_id, me, 'member')
  on conflict (project_id, user_id) do nothing;
  update ops.invites set accepted_at = now(), accepted_by = me where id = inv.id;
  return slug;
end $$;

create or replace function ops.revoke_invite(p_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  select i.project_id into pid from ops.invites i where i.id = p_invite;
  if pid is null or not ops.is_owner(pid) then raise exception 'only an owner of this app can revoke invites' using errcode = 'PT403'; end if;
  update ops.invites set revoked_at = now() where id = p_invite and accepted_at is null and revoked_at is null;
end $$;

-- An owner removes a member; a member removes themselves (leaves). Owners are not removed here,
-- so a project always keeps its owner.
create or replace function ops.remove_member(p_project uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r text;
begin
  if (select auth.uid()) is null then raise exception 'sign in first' using errcode = '28000'; end if;
  if not (ops.is_owner(p_project) or p_user = (select auth.uid())) then
    raise exception 'only an owner of this app can remove members' using errcode = 'PT403';
  end if;
  select m.role into r from ops.members m where m.project_id = p_project and m.user_id = p_user;
  if r is null then raise exception 'not a member' using errcode = 'PT404'; end if;
  if r = 'owner' then raise exception 'the owner cannot be removed' using errcode = 'PT409'; end if;
  delete from ops.members where project_id = p_project and user_id = p_user;
end $$;

-- ── grants ──────────────────────────────────────────────────────────────────────────────

revoke execute on function ops.plan_team_members(text) from public, anon, authenticated;
revoke execute on function ops.is_admin_user(uuid) from public, anon, authenticated;
revoke execute on function ops.is_owner_user(uuid, uuid) from public, anon, authenticated;
revoke execute on function ops.check_team_members(uuid, uuid) from public, anon, authenticated;
revoke execute on function ops.invite_token_hash(text) from public, anon, authenticated;
grant execute on function ops.is_owner(uuid) to authenticated;              -- the invites policy calls it
grant execute on function ops.invite_preview(text) to authenticated;
grant execute on function ops.accept_invite(text) to authenticated;
grant execute on function ops.revoke_invite(uuid) to authenticated;
grant execute on function ops.remove_member(uuid, uuid) to authenticated;
revoke execute on function ops_api.team_create_invite(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function ops_api.invite_mail(uuid) from public, anon, authenticated;
grant execute on function ops_api.team_create_invite(uuid, uuid, text) to service_role;
grant execute on function ops_api.invite_mail(uuid) to service_role;
