-- Rename the schemas: `appops` → `ops` (tables and the dashboard's functions) and
-- `appops_api` → `ops_api` (what the edge function calls). The bucket `appops-attachments` and the
-- edge function `appops-api` keep their names.
--
-- ALTER SCHEMA … RENAME keeps tables, grants, RLS policies, triggers and the storage policy (they
-- point at objects, not names). Function bodies are text, and every function here runs with
-- `search_path = ''` and fully qualified names, so each body is rewritten to the new names.
-- After this migration, expose `ops, ops_api` instead of `appops, appops_api` in the API settings
-- (config.toml [api] schemas, `supabase config push`).

alter schema appops rename to ops;
alter schema appops_api rename to ops_api;

do $$
declare
  fn record;
  def text;
  renamed text;
begin
  for fn in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('ops', 'ops_api') and p.prokind = 'f'
  loop
    def := pg_get_functiondef(fn.oid);
    renamed := regexp_replace(def, '\mappops_api\.', 'ops_api.', 'g');
    renamed := regexp_replace(renamed, '\mappops\.', 'ops.', 'g');
    if renamed <> def then
      execute renamed;
    end if;
  end loop;
end $$;

comment on schema ops is 'AppOps: tables and the dashboard''s functions (members only, via RLS).';
comment on schema ops_api is 'AppOps: functions the appops-api edge function calls (service role only).';
