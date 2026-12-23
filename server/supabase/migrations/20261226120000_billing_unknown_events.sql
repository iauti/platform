-- Stripe events for accounts we do not know are logged.
--
-- ops.billing_events held only applied events (webhook idempotency). The webhook now also logs an
-- event that names no account we know (status 'unknown_account', with how often it arrived), so
-- an operator can see it and resend it from Stripe once the account exists. Such a row does not
-- count as processed: billing_event_seen looks at applied rows only, and billing_mark_event turns
-- a logged row into an applied one. See retryUnknownAccount in packages/billing for when the
-- webhook asks Stripe to retry (non-2xx) and when it answers 200.

alter table ops.billing_events
  add column status text not null default 'applied' check (status in ('applied', 'unknown_account')),
  add column attempts integer not null default 1,
  add column last_seen_at timestamptz not null default now();

create or replace function ops_api.billing_event_seen(p_event text)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from ops.billing_events e where e.id = p_event and e.status = 'applied')
$$;

create or replace function ops_api.billing_mark_event(p_event text, p_type text)
returns void language sql set search_path = '' as $$
  insert into ops.billing_events as e (id, type, status) values (p_event, p_type, 'applied')
  on conflict (id) do update set status = 'applied', processed_at = now(), last_seen_at = now()
    where e.status <> 'applied'
$$;

create or replace function ops_api.billing_log_unknown(p_event text, p_type text)
returns void language sql set search_path = '' as $$
  insert into ops.billing_events as e (id, type, status) values (p_event, p_type, 'unknown_account')
  on conflict (id) do update set attempts = e.attempts + 1, last_seen_at = now()
    where e.status = 'unknown_account'
$$;

revoke execute on function ops_api.billing_log_unknown(text, text) from public, anon, authenticated;
grant execute on function ops_api.billing_log_unknown(text, text) to service_role;
