-- Daily "usage nearing limit" mail for Free accounts.
--
-- 1. ops.notification_preferences.usage: the owner's switch for install-limit warnings (on by
--    default; switched off in any project of the account means off for the account).
-- 2. ops_api.notification_account also returns that switch.
-- 3. ops_api.usage_candidates(plan, min): accounts on a plan with at least `min` installs seen in
--    the last 30 days (the same count as ops.account_usage). The `jobs` edge function compares
--    them with the plan's limit (@iauti/platform-billing usage-alerts) and mails the owner; the
--    mail ledger (ops.mail_log) keys usage-near-limit:<account>:<near|over>:<YYYY-MM>, so each
--    step mails once a month however often the job runs.
-- 4. ops.trigger_usage_alerts() + a pg_cron job at 07:00 UTC that POSTs to the function. The URL
--    and the shared secret are read from Supabase Vault at run time, never stored here:
--      select vault.create_secret('https://<ref>.supabase.co/functions/v1', 'platform_functions_url');
--      select vault.create_secret('<random>', 'jobs_cron_secret');   -- = the function's JOBS_CRON_SECRET
--    Without them the job logs a notice and does nothing. Where pg_cron or pg_net are not
--    available (local test databases) the schedule is skipped.

-- ── 1. preference ───────────────────────────────────────────────────────────────────────

alter table ops.notification_preferences add column usage boolean not null default true;
comment on column ops.notification_preferences.usage is
  'Install-limit warnings (account owners only). False in any project of the account turns them off.';

revoke insert, update on ops.notification_preferences from authenticated;
grant insert (project_id, user_id, feedback, replies, usage, updated_at), update (feedback, replies, usage, updated_at)
  on ops.notification_preferences to authenticated;

-- ── 2. owner's switch in the account directory ──────────────────────────────────────────

drop function if exists ops_api.notification_account(uuid);
create function ops_api.notification_account(p_account uuid)
returns table (owner_id uuid, email text, project_slug text, usage boolean)
language sql stable security definer set search_path = '' as $$
  select a.owner_id, u.email::text,
    (select p.slug from ops.projects p where p.account_id = a.id order by p.created_at limit 1),
    (select bool_and(np.usage) from ops.notification_preferences np
       join ops.projects p on p.id = np.project_id
     where p.account_id = a.id and np.user_id = a.owner_id)
  from ops.accounts a join auth.users u on u.id = a.owner_id
  where a.id = p_account
$$;
revoke execute on function ops_api.notification_account(uuid) from public, anon, authenticated;
grant execute on function ops_api.notification_account(uuid) to service_role;

-- ── 3. candidates ───────────────────────────────────────────────────────────────────────

create or replace function ops_api.usage_candidates(p_plan text, p_min_installs bigint)
returns table (account_id uuid, plan text, active_installs bigint)
language sql stable set search_path = '' as $$
  select a.id, a.plan, count(i.*)
  from ops.accounts a
  join ops.projects p on p.account_id = a.id
  join ops.installs i on i.project_id = p.id and i.last_seen_at > now() - interval '30 days'
  where a.plan = p_plan
  group by a.id, a.plan
  having count(i.*) >= greatest(p_min_installs, 1)
  order by a.id
$$;
revoke execute on function ops_api.usage_candidates(text, bigint) from public, anon, authenticated;
grant execute on function ops_api.usage_candidates(text, bigint) to service_role;

-- ── 4. schedule ─────────────────────────────────────────────────────────────────────────

-- Called by pg_cron. Reads the function URL and secret from Vault; missing ones are a notice.
create or replace function ops.trigger_usage_alerts()
returns void language plpgsql security definer set search_path = '' as $$
declare
  base text;
  secret text;
begin
  if to_regnamespace('vault') is null or to_regnamespace('net') is null then
    raise notice 'usage alerts: vault or pg_net missing, nothing sent';
    return;
  end if;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'platform_functions_url' limit 1$q$ into base;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'jobs_cron_secret' limit 1$q$ into secret;
  if base is null or secret is null then
    raise notice 'usage alerts: set the vault secrets platform_functions_url and jobs_cron_secret';
    return;
  end if;
  execute $q$select net.http_post(url := $1, headers := $2, body := '{}'::jsonb, timeout_milliseconds := 60000)$q$
    using rtrim(base, '/') || '/jobs/usage-alerts',
          jsonb_build_object('content-type', 'application/json', 'x-cron-secret', secret);
end $$;
revoke execute on function ops.trigger_usage_alerts() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron;
    perform cron.schedule('usage-alerts', '0 7 * * *', 'select ops.trigger_usage_alerts()');
  else
    raise notice 'pg_cron or pg_net not available: usage-alerts not scheduled';
  end if;
end $$;
