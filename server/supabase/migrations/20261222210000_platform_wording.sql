-- IAUTI Platform: product name in the schema comments and the manifest error message.
comment on schema ops is 'IAUTI Platform: tables and the dashboard''s functions (members only, via RLS).';
comment on schema ops_api is 'IAUTI Platform: functions the platform-api edge function calls (service role only).';

do $$
declare def text;
begin
  def := pg_get_functiondef('ops.publish_manifest(uuid, jsonb, integer)'::regprocedure);
  execute replace(def, 'not an AppOps v1 manifest', 'not an IAUTI Platform v1 manifest');
end $$;
