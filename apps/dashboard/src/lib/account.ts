import 'server-only';
import { cache } from 'react';
import { entitlementsOf, usageFrom, type AccountRow } from './billing';
import type { PlatformClient } from './supabase/server';

const COLUMNS = 'id, owner_id, plan, subscription_status, current_period_end, cancel_at_period_end, has_billing, price_lookup_key';

/**
 * The billing account that owns a project (RLS: members can read it), its entitlements and usage.
 * Members read the plan columns only; Stripe ids stay with the owner (`has_billing` says whether there is a customer).
 */
export const accountFor = cache(async (supabase: PlatformClient, accountId: string | null) => {
  if (!accountId) return { account: null, entitlements: entitlementsOf(null), usage: usageFrom(null) };
  const [accountRes, usageRes] = await Promise.all([
    supabase.from('accounts').select(COLUMNS).eq('id', accountId).maybeSingle(),
    supabase.rpc('account_usage', { p_account: accountId }),
  ]);
  const account = (accountRes.data as AccountRow | null) ?? null;
  return { account, entitlements: entitlementsOf(account), usage: usageFrom(usageRes.data?.[0]) };
});

/** The signed-in user's own account (created on first use): what /new checks before a new app. */
export async function myAccount(supabase: PlatformClient) {
  const { data, error } = await supabase.rpc('my_account');
  if (error || !data) return { account: null, entitlements: entitlementsOf(null), usage: usageFrom(null) };
  const account = data as unknown as AccountRow;
  const { data: usage } = await supabase.rpc('account_usage', { p_account: account.id });
  return { account, entitlements: entitlementsOf(account), usage: usageFrom(usage?.[0]) };
}
