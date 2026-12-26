-- The EU right of withdrawal (Directive (EU) 2023/2673, §13a FAGG): the online withdrawal
-- function on the billing page and its record.
--
-- 1. ops.accounts.subscription_started_at: when the current subscription started (Stripe's
--    `start_date`), written by the webhook. The billing page shows "Withdraw from contract here"
--    for 14 days from it. Members may read it with the other plan columns.
-- 2. ops.withdrawals: one row per withdrawn subscription. The billing function claims it first
--    (status pending, with the time the request was received), cancels and refunds in Stripe, then
--    completes it with the refund. Only service_role writes; the account owner reads their own.
--    The row outlives the account (account_id set null when the owner deletes their user): it is
--    the seller's record of the refund.
-- 3. ops_api.billing_claim_withdrawal / billing_complete_withdrawal / billing_latest_withdrawal
--    (service role) and billing_update_account with the new column.

-- ── 1. subscription start ───────────────────────────────────────────────────────────────

alter table ops.accounts add column subscription_started_at timestamptz;
grant select (subscription_started_at) on ops.accounts to authenticated;

create or replace function ops_api.billing_update_account(p_account uuid, p_patch jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(p_patch) <> 'object' then raise exception 'patch must be an object' using errcode = '22023'; end if;
  update ops.accounts a set
    plan = case when p_patch ? 'plan' then p_patch->>'plan' else a.plan end,
    stripe_customer_id = case when p_patch ? 'stripe_customer_id' then p_patch->>'stripe_customer_id' else a.stripe_customer_id end,
    stripe_subscription_id = case when p_patch ? 'stripe_subscription_id' then p_patch->>'stripe_subscription_id' else a.stripe_subscription_id end,
    subscription_status = case when p_patch ? 'subscription_status' then p_patch->>'subscription_status' else a.subscription_status end,
    price_lookup_key = case when p_patch ? 'price_lookup_key' then p_patch->>'price_lookup_key' else a.price_lookup_key end,
    current_period_end = case when p_patch ? 'current_period_end' then (p_patch->>'current_period_end')::timestamptz else a.current_period_end end,
    cancel_at_period_end = case when p_patch ? 'cancel_at_period_end' then coalesce((p_patch->>'cancel_at_period_end')::boolean, false) else a.cancel_at_period_end end,
    stripe_event_at = case when p_patch ? 'stripe_event_at' then (p_patch->>'stripe_event_at')::timestamptz else a.stripe_event_at end,
    subscription_started_at = case when p_patch ? 'subscription_started_at' then (p_patch->>'subscription_started_at')::timestamptz else a.subscription_started_at end,
    updated_at = now()
  where a.id = p_account;
  if not found then raise exception 'unknown account' using errcode = 'P0002'; end if;
end $$;

-- ── 2. withdrawals ──────────────────────────────────────────────────────────────────────

create table ops.withdrawals (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references ops.accounts (id) on delete set null,
  stripe_subscription_id text not null unique check (char_length(stripe_subscription_id) <= 255),
  -- When the first request arrived: the moment of withdrawal, and what the refund is counted to.
  received_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  email text not null check (char_length(email) between 3 and 320),
  plan text not null default 'pro' check (plan in ('free', 'pro')),
  billing_interval text check (billing_interval in ('month', 'year')),
  subscription_started_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'completed')),
  -- Minor units (cents), VAT included; set when completed.
  refund_amount integer check (refund_amount >= 0),
  currency text check (char_length(currency) = 3),
  stripe_refund_id text check (char_length(stripe_refund_id) <= 255),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);
create index withdrawals_account on ops.withdrawals (account_id, received_at desc);

alter table ops.withdrawals enable row level security;
create policy "owners read their withdrawals" on ops.withdrawals
  for select to authenticated
  using (exists (select 1 from ops.accounts a where a.id = account_id and a.owner_id = (select auth.uid())));
revoke all on ops.withdrawals from public, anon, authenticated;
grant select on ops.withdrawals to authenticated;
grant all on ops.withdrawals to service_role;

-- ── 3. ops_api (service role) ───────────────────────────────────────────────────────────

-- Records the withdrawal once per subscription; a second claim returns the first row unchanged.
create or replace function ops_api.billing_claim_withdrawal(
  p_account uuid, p_subscription text, p_name text, p_email text, p_plan text, p_interval text,
  p_started_at timestamptz, p_received_at timestamptz
)
returns setof ops.withdrawals language plpgsql set search_path = '' as $$
begin
  insert into ops.withdrawals (account_id, stripe_subscription_id, received_at, name, email, plan, billing_interval, subscription_started_at)
  values (p_account, p_subscription, coalesce(p_received_at, now()), p_name, p_email, coalesce(p_plan, 'pro'), p_interval, p_started_at)
  on conflict (stripe_subscription_id) do nothing;
  return query select w.* from ops.withdrawals w where w.stripe_subscription_id = p_subscription and w.account_id = p_account;
  if not found then raise exception 'subscription withdrawn by another account' using errcode = '23505'; end if;
end $$;

-- Completes a pending withdrawal; a completed one is returned as it is.
create or replace function ops_api.billing_complete_withdrawal(p_withdrawal uuid, p_amount integer, p_currency text, p_refund text)
returns setof ops.withdrawals language plpgsql set search_path = '' as $$
begin
  update ops.withdrawals w set status = 'completed', refund_amount = p_amount, currency = p_currency,
    stripe_refund_id = p_refund, completed_at = now()
  where w.id = p_withdrawal and w.status = 'pending';
  return query select w.* from ops.withdrawals w where w.id = p_withdrawal;
  if not found then raise exception 'unknown withdrawal' using errcode = 'P0002'; end if;
end $$;

create or replace function ops_api.billing_latest_withdrawal(p_account uuid)
returns setof ops.withdrawals language sql stable set search_path = '' as $$
  select w.* from ops.withdrawals w where w.account_id = p_account order by w.received_at desc limit 1
$$;

revoke execute on function ops_api.billing_claim_withdrawal(uuid, text, text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function ops_api.billing_complete_withdrawal(uuid, integer, text, text) from public, anon, authenticated;
revoke execute on function ops_api.billing_latest_withdrawal(uuid) from public, anon, authenticated;
grant execute on function ops_api.billing_claim_withdrawal(uuid, text, text, text, text, text, timestamptz, timestamptz) to service_role;
grant execute on function ops_api.billing_complete_withdrawal(uuid, integer, text, text) to service_role;
grant execute on function ops_api.billing_latest_withdrawal(uuid) to service_role;
