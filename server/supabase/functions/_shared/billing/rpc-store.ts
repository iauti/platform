// Generated from packages/billing/src/rpc-store.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * BillingStore over the `ops_api` SQL functions (service role), with any client that has
 * `rpc(fn, args)`: supabase-js `.schema('ops_api')` in the edge function, a fake in tests.
 * Columns are snake_case in SQL and camelCase here.
 */
import { isSubscriptionStatus, type AccountPatch, type BillingAccount } from './account.ts';
import { isPlanId } from './plans.ts';
import type { AccountRef, BillingStore } from './store.ts';
import type { WithdrawalRecord } from './withdrawal.ts';

export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

type Row = Record<string, unknown>;

export function accountFromRow(row: Row): BillingAccount {
  const s = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    plan: isPlanId(row.plan) ? row.plan : 'free',
    stripeCustomerId: s(row.stripe_customer_id),
    stripeSubscriptionId: s(row.stripe_subscription_id),
    subscriptionStatus: isSubscriptionStatus(row.subscription_status) ? row.subscription_status : null,
    priceLookupKey: s(row.price_lookup_key),
    currentPeriodEnd: s(row.current_period_end),
    cancelAtPeriodEnd: row.cancel_at_period_end === true,
    stripeEventAt: s(row.stripe_event_at),
    subscriptionStartedAt: s(row.subscription_started_at),
  };
}

export function withdrawalFromRow(row: Row): WithdrawalRecord {
  const s = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const interval = row.billing_interval === 'month' || row.billing_interval === 'year' ? row.billing_interval : null;
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    subscriptionId: String(row.stripe_subscription_id),
    receivedAt: String(row.received_at),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    plan: s(row.plan) ?? 'pro',
    interval,
    subscriptionStartedAt: s(row.subscription_started_at),
    status: row.status === 'completed' ? 'completed' : 'pending',
    refundAmount: typeof row.refund_amount === 'number' ? row.refund_amount : row.refund_amount == null ? null : Number(row.refund_amount),
    currency: s(row.currency),
    refundId: s(row.stripe_refund_id),
  };
}

const COLUMNS: Record<keyof AccountPatch, string> = {
  plan: 'plan',
  stripeCustomerId: 'stripe_customer_id',
  stripeSubscriptionId: 'stripe_subscription_id',
  subscriptionStatus: 'subscription_status',
  priceLookupKey: 'price_lookup_key',
  currentPeriodEnd: 'current_period_end',
  cancelAtPeriodEnd: 'cancel_at_period_end',
  stripeEventAt: 'stripe_event_at',
  subscriptionStartedAt: 'subscription_started_at',
};

export function patchToRow(patch: AccountPatch): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(patch)) {
    const column = COLUMNS[k as keyof AccountPatch];
    if (column && v !== undefined) out[column] = v;
  }
  return out;
}

export function rpcBillingStore(client: RpcClient): BillingStore {
  async function call(fn: string, args: Record<string, unknown>) {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw Object.assign(new Error(`${fn}: ${error.code ?? 'error'}`), { code: error.code });
    return data;
  }
  const one = (data: unknown): Row | null => {
    const row = Array.isArray(data) ? data[0] : data;
    return row && typeof row === 'object' && (row as Row).id ? (row as Row) : null;
  };
  return {
    async findAccount(ref: AccountRef) {
      const row = one(await call('billing_find_account', { p_account: ref.accountId ?? null, p_subscription: ref.subscriptionId ?? null, p_customer: ref.customerId ?? null }));
      return row ? accountFromRow(row) : null;
    },
    async accountForUser(userId: string) {
      const row = one(await call('billing_account_for_user', { p_user: userId }));
      if (!row) throw new Error('billing_account_for_user returned nothing');
      return accountFromRow(row);
    },
    async updateAccount(id: string, patch: AccountPatch) {
      await call('billing_update_account', { p_account: id, p_patch: patchToRow(patch) });
    },
    async hasProcessed(eventId: string) {
      return (await call('billing_event_seen', { p_event: eventId })) === true;
    },
    async markProcessed(eventId: string, type: string) {
      await call('billing_mark_event', { p_event: eventId, p_type: type });
    },
    async recordUnknown(eventId: string, type: string) {
      await call('billing_log_unknown', { p_event: eventId, p_type: type });
    },
    async latestWithdrawal(accountId) {
      const row = one(await call('billing_latest_withdrawal', { p_account: accountId }));
      return row ? withdrawalFromRow(row) : null;
    },
    async claimWithdrawal(c) {
      const row = one(
        await call('billing_claim_withdrawal', {
          p_account: c.accountId,
          p_subscription: c.subscriptionId,
          p_name: c.name,
          p_email: c.email,
          p_plan: c.plan,
          p_interval: c.interval,
          p_started_at: c.subscriptionStartedAt,
          p_received_at: c.receivedAt,
        }),
      );
      if (!row) throw new Error('billing_claim_withdrawal returned nothing');
      return withdrawalFromRow(row);
    },
    async completeWithdrawal(id, r) {
      const row = one(await call('billing_complete_withdrawal', { p_withdrawal: id, p_amount: r.refundAmount, p_currency: r.currency, p_refund: r.refundId }));
      if (!row) throw new Error('billing_complete_withdrawal returned nothing');
      return withdrawalFromRow(row);
    },
  };
}
