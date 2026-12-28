import 'server-only';
import { cache } from 'react';
import { entitlementsOf, installStateFrom, usageFrom, type AccountRow } from './billing';
import type { PlatformClient } from './supabase/server';
import type { WithdrawalRow } from './withdrawal';

const COLUMNS = 'id, owner_id, plan, subscription_status, current_period_end, cancel_at_period_end, has_billing, price_lookup_key, subscription_started_at';

/**
 * The billing account that owns a project (RLS: members can read it), its entitlements and usage.
 * Members read the plan columns only; Stripe ids stay with the owner (`has_billing` says whether there is a customer).
 */
export const accountFor = cache(async (supabase: PlatformClient, accountId: string | null) => {
  if (!accountId) return { account: null, entitlements: entitlementsOf(null), usage: usageFrom(null), installState: installStateFrom(null) };
  const [accountRes, usageRes, stateRes] = await Promise.all([
    supabase.from('accounts').select(COLUMNS).eq('id', accountId).maybeSingle(),
    supabase.rpc('account_usage', { p_account: accountId }),
    supabase.rpc('account_install_state', { p_account: accountId }),
  ]);
  const account = (accountRes.data as AccountRow | null) ?? null;
  const installState = installStateFrom(stateRes.data?.[0]);
  return { account, entitlements: entitlementsOf(account, installState), usage: usageFrom(usageRes.data?.[0]), installState };
});

/** The account's newest withdrawal (RLS: the owner reads their own; others get none). */
export async function latestWithdrawal(supabase: PlatformClient, accountId: string | null): Promise<WithdrawalRow | null> {
  if (!accountId) return null;
  const { data } = await supabase
    .from('withdrawals')
    .select('received_at, email, refund_amount, currency, status')
    .eq('account_id', accountId)
    .order('received_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as WithdrawalRow | null) ?? null;
}

/** The signed-in user's own account (created on first use): what /new checks before a new app. */
export async function myAccount(supabase: PlatformClient) {
  const { data, error } = await supabase.rpc('my_account');
  if (error || !data) return { account: null, entitlements: entitlementsOf(null), usage: usageFrom(null), installState: installStateFrom(null) };
  const account = data as unknown as AccountRow;
  const [{ data: usage }, { data: state }] = await Promise.all([
    supabase.rpc('account_usage', { p_account: account.id }),
    supabase.rpc('account_install_state', { p_account: account.id }),
  ]);
  const installState = installStateFrom(state?.[0]);
  return { account, entitlements: entitlementsOf(account, installState), usage: usageFrom(usage?.[0]), installState };
}
