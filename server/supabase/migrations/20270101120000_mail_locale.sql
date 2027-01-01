-- Mail in the recipient's language (English or German).
--
-- The language is the one the person uses the dashboard in. It is kept with their account, in
-- Supabase Auth's user metadata (`auth.users.raw_user_meta_data ->> 'locale'`): the dashboard
-- saves it when they switch its language or sign in from a German page, the login form passes it
-- when an account is created, and the Supabase Auth mail templates read it as `{{ .Data.locale }}`.
-- No table or column here: only the lookups the edge functions mail from return it.
--
-- 1. ops.mail_locale(metadata): 'de' when the metadata says German, else 'en'.
-- 2. ops_api.notification_project / notification_account: each recipient's `locale`.
-- 3. ops_api.invite_mail: the inviter's `inviter_locale` (the invitee has no account yet).

-- ── 1. the language ─────────────────────────────────────────────────────────────────────

create or replace function ops.mail_locale(p_meta jsonb)
returns text language sql immutable set search_path = '' as $$
  select case when lower(coalesce(p_meta ->> 'locale', '')) ~ '^de([-_]|$)' then 'de' else 'en' end
$$;
revoke execute on function ops.mail_locale(jsonb) from public, anon, authenticated;

-- ── 2. notification directory ───────────────────────────────────────────────────────────

drop function if exists ops_api.notification_project(uuid);
create function ops_api.notification_project(p_project uuid)
returns table (project_name text, project_slug text, user_id uuid, email text, feedback boolean, replies boolean, locale text)
language sql stable security definer set search_path = '' as $$
  select p.name, p.slug, m.user_id, u.email::text, np.feedback, np.replies, ops.mail_locale(u.raw_user_meta_data)
  from ops.projects p
  join ops.members m on m.project_id = p.id
  join auth.users u on u.id = m.user_id
  left join ops.notification_preferences np on np.project_id = p.id and np.user_id = m.user_id
  where p.id = p_project
  order by m.created_at
$$;
revoke execute on function ops_api.notification_project(uuid) from public, anon, authenticated;
grant execute on function ops_api.notification_project(uuid) to service_role;

drop function if exists ops_api.notification_account(uuid);
create function ops_api.notification_account(p_account uuid)
returns table (owner_id uuid, email text, project_slug text, usage boolean, locale text)
language sql stable security definer set search_path = '' as $$
  select a.owner_id, u.email::text,
    (select p.slug from ops.projects p where p.account_id = a.id order by p.created_at limit 1),
    (select bool_and(np.usage) from ops.notification_preferences np
       join ops.projects p on p.id = np.project_id
     where p.account_id = a.id and np.user_id = a.owner_id),
    ops.mail_locale(u.raw_user_meta_data)
  from ops.accounts a join auth.users u on u.id = a.owner_id
  where a.id = p_account
$$;
revoke execute on function ops_api.notification_account(uuid) from public, anon, authenticated;
grant execute on function ops_api.notification_account(uuid) to service_role;

-- ── 3. invite mail ──────────────────────────────────────────────────────────────────────

drop function if exists ops_api.invite_mail(uuid);
create function ops_api.invite_mail(p_invite uuid)
returns table (email text, project_name text, project_slug text, inviter_email text, expires_at timestamptz, inviter_locale text)
language sql stable security definer set search_path = '' as $$
  select i.email, p.name, p.slug, u.email::text, i.expires_at, ops.mail_locale(u.raw_user_meta_data)
  from ops.invites i
  join ops.projects p on p.id = i.project_id
  left join auth.users u on u.id = i.invited_by
  where i.id = p_invite and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
$$;
revoke execute on function ops_api.invite_mail(uuid) from public, anon, authenticated;
grant execute on function ops_api.invite_mail(uuid) to service_role;
