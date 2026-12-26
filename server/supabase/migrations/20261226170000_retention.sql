-- How long data is kept (privacy policy §4), enforced nightly.
--
--   1. ops_api.retention_sweep(p_days) deletes, for every plan alike, what is older than p_days
--      (395 = 13 months, the longest history window of 365 days plus a month's grace so a renewal
--      or a late payment never loses data):
--        - feedback threads whose last message (or the report itself) is older (messages cascade),
--        - installs not seen since (their push cooldowns and deliveries go with them),
--        - per-day install counts,
--      and, on their own clocks, push delivery records after 90 days and spent cooldowns after 30.
--      It returns the storage folders (`<project>/<report>`) of the deleted threads so the jobs
--      function can remove their screenshots, plus counts.
--   2. pg_cron 'retention' at 03:00 UTC calls jobs/retention through ops.trigger_job.

create or replace function ops_api.retention_sweep(p_days integer default 395)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cutoff timestamptz := now() - make_interval(days => greatest(coalesce(p_days, 395), 395));
  folders text[];
  n_reports integer; n_installs integer; n_days integer; n_deliveries integer; n_cooldowns integer;
begin
  with gone as (
    delete from ops.reports r
    where r.created_at < cutoff
      and not exists (select 1 from ops.messages m where m.project_id = r.project_id and m.report_id = r.id and m.created_at >= cutoff)
    returning r.project_id, r.id, r.attachments
  )
  select coalesce(array_agg(g.project_id::text || '/' || g.id) filter (where jsonb_array_length(g.attachments) > 0), '{}'), count(*)
    into folders, n_reports
  from gone g;

  delete from ops.push_deliveries d using ops.installs i
   where d.project_id = i.project_id and d.install_id = i.install_id and i.last_seen_at < cutoff;
  delete from ops.push_cooldowns c using ops.installs i
   where c.project_id = i.project_id and c.install_id = i.install_id and i.last_seen_at < cutoff;
  delete from ops.installs i where i.last_seen_at < cutoff;
  get diagnostics n_installs = row_count;

  delete from ops.install_days d where d.day < cutoff::date;
  get diagnostics n_days = row_count;

  delete from ops.push_deliveries d where d.updated_at < now() - interval '90 days';
  get diagnostics n_deliveries = row_count;
  delete from ops.push_cooldowns c where c.last_sent_at < now() - interval '30 days';
  get diagnostics n_cooldowns = row_count;

  return jsonb_build_object(
    'folders', to_jsonb(folders),
    'reports', n_reports, 'installs', n_installs, 'installDays', n_days,
    'pushDeliveries', n_deliveries, 'pushCooldowns', n_cooldowns
  );
end $$;

revoke execute on function ops_api.retention_sweep(integer) from public, anon, authenticated;
grant execute on function ops_api.retention_sweep(integer) to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron;
    perform cron.schedule('retention', '0 3 * * *', $c$select ops.trigger_job('jobs/retention')$c$);
  else
    raise notice 'pg_cron or pg_net not available: retention not scheduled';
  end if;
end $$;
