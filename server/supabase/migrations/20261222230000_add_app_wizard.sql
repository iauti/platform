-- "Add an app" wizard: check a slug before creating, and create a project with its first manifest
-- in one transaction (store links, current versions, feedback settings), so a new project never
-- sits half set up. `create_project` stays as it is for other callers.

-- Whether a slug is free. Projects are invisible to non-members (RLS), so the dashboard cannot
-- tell "taken" from "not yours" without this. It reveals only that a slug exists, which creating
-- one would reveal anyway.
create or replace function ops.slug_available(p_slug text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
     and p_slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'
     and not exists (select 1 from ops.projects p where p.slug = p_slug)
$$;

-- Creates the project, makes the caller its owner and publishes `p_manifest` as revision 1.
-- The envelope is set here: schemaVersion 1, app = slug, manifestVersion 1, publishedAt now.
create or replace function ops.create_app(p_slug text, p_name text, p_manifest jsonb default '{}'::jsonb)
returns ops.projects language plpgsql security definer set search_path = '' as $$
declare p ops.projects; m jsonb;
begin
  if (select auth.uid()) is null then raise exception 'sign in first'; end if;
  if p_manifest is null or jsonb_typeof(p_manifest) <> 'object' then raise exception 'the manifest must be a JSON object'; end if;
  if p_manifest ? 'platforms' and jsonb_typeof(p_manifest->'platforms') <> 'object' then
    raise exception 'manifest platforms must be an object';
  end if;
  insert into ops.projects (slug, name) values (p_slug, p_name) returning * into p;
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

revoke all on function ops.slug_available(text) from public, anon;
revoke all on function ops.create_app(text, text, jsonb) from public, anon;
grant execute on function ops.slug_available(text) to authenticated;
grant execute on function ops.create_app(text, text, jsonb) to authenticated;
