-- Stripe ids are the owner's business.
--
-- Members of an account's projects could read the whole ops.accounts row, Stripe customer and
-- subscription ids included. `authenticated` now reads only the plan columns; whether the
-- account has a Stripe customer (the billing page's "Manage billing") is `has_billing`. The owner
-- gets their own full row from ops.my_account(); the billing edge function (service role) reads
-- everything as before.

alter table ops.accounts add column has_billing boolean generated always as (stripe_customer_id is not null) stored;

revoke select on ops.accounts from authenticated;
grant select (id, owner_id, plan, subscription_status, price_lookup_key, current_period_end, cancel_at_period_end, has_billing, created_at, updated_at)
  on ops.accounts to authenticated;
