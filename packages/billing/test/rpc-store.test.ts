import { describe, expect, it } from 'vitest';
import { accountFromRow, patchToRow, rpcBillingStore, type RpcClient } from '../src';

describe('rpc billing store', () => {
  it('calls the ops_api functions with snake_case arguments', async () => {
    const calls: [string, unknown][] = [];
    const row = { id: 'a1', owner_id: 'u1', plan: 'pro', stripe_customer_id: 'cus', subscription_status: 'active', cancel_at_period_end: false };
    const client: RpcClient = {
      rpc: async (fn, args) => {
        calls.push([fn, args]);
        if (fn === 'billing_event_seen') return { data: true, error: null };
        if (fn === 'billing_find_account' || fn === 'billing_account_for_user') return { data: [row], error: null };
        return { data: null, error: null };
      },
    };
    const store = rpcBillingStore(client);
    expect(await store.findAccount({ customerId: 'cus' })).toMatchObject({ id: 'a1', plan: 'pro', stripeCustomerId: 'cus', subscriptionStatus: 'active' });
    expect((await store.accountForUser('u1')).ownerId).toBe('u1');
    await store.updateAccount('a1', { plan: 'free', stripeSubscriptionId: null, cancelAtPeriodEnd: true });
    expect(await store.hasProcessed('evt')).toBe(true);
    await store.markProcessed('evt', 'invoice.payment_failed');
    await store.recordUnknown('evt2', 'customer.subscription.updated');
    expect(calls).toEqual([
      ['billing_find_account', { p_account: null, p_subscription: null, p_customer: 'cus' }],
      ['billing_account_for_user', { p_user: 'u1' }],
      ['billing_update_account', { p_account: 'a1', p_patch: { plan: 'free', stripe_subscription_id: null, cancel_at_period_end: true } }],
      ['billing_event_seen', { p_event: 'evt' }],
      ['billing_mark_event', { p_event: 'evt', p_type: 'invoice.payment_failed' }],
      ['billing_log_unknown', { p_event: 'evt2', p_type: 'customer.subscription.updated' }],
    ]);
  });

  it('errors carry only the code', async () => {
    const store = rpcBillingStore({ rpc: async () => ({ data: null, error: { code: '42501', message: 'secret detail' } }) });
    await expect(store.hasProcessed('e')).rejects.toThrow('billing_event_seen: 42501');
  });

  it('maps rows leniently', () => {
    expect(accountFromRow({ id: 1, owner_id: 2, plan: 'weird', subscription_status: 'nope' })).toMatchObject({ id: '1', plan: 'free', subscriptionStatus: null });
    expect(patchToRow({ currentPeriodEnd: undefined, priceLookupKey: 'k' })).toEqual({ price_lookup_key: 'k' });
  });
});
