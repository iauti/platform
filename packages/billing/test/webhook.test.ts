import { describe, expect, it } from 'vitest';
import { UNKNOWN_ACCOUNT_RETRY_SECONDS, applyStripeEvent, memoryBillingStore, newAccount, retryUnknownAccount, type ProviderEvent } from '../src';
import { ACCOUNT, checkoutCompleted, paymentFailed, subscriptionEvent } from './fixtures/events';

const setup = () => memoryBillingStore([newAccount(ACCOUNT, 'user-1')]);
const ev = (e: unknown) => e as ProviderEvent;

describe('applyStripeEvent', () => {
  it('checkout.session.completed links customer and subscription and turns Pro on', async () => {
    const store = setup();
    const out = await applyStripeEvent(ev(checkoutCompleted), store);
    expect(out).toMatchObject({ status: 'applied', accountId: ACCOUNT, planBefore: 'free', planAfter: 'pro' });
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'pro', stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1', subscriptionStatus: 'active' });
  });

  it('checkout for Indie turns Indie on, from the plan Checkout recorded', async () => {
    const store = setup();
    const indie = { ...checkoutCompleted, data: { object: { ...checkoutCompleted.data.object, metadata: { account_id: ACCOUNT, plan: 'indie' } } } };
    expect(await applyStripeEvent(ev(indie), store)).toMatchObject({ planAfter: 'indie' });
  });

  it('the plan comes from the price; a Studio extra-installs item in front does not hide it', async () => {
    const store = setup();
    const items = { data: [
      { id: 'si_x', price: { id: 'price_x', lookup_key: 'studio_extra_25k_monthly_eur' }, quantity: 2 },
      { id: 'si_1', current_period_end: 1_769_078_400, price: { id: 'price_s', lookup_key: 'studio_monthly_eur', unit_amount: 4900, currency: 'eur', recurring: { interval: 'month' } } },
    ] };
    const out = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.created', 'active', 1_766_400_100, 'evt_s1', { items })), store);
    expect(out).toMatchObject({ planAfter: 'studio', contract: { plan: 'studio', amount: 4900, interval: 'month' } });
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'studio', priceLookupKey: 'studio_monthly_eur' });
  });

  it('moving from Indie to Pro on the same subscription is a plan change, not a new contract', async () => {
    const store = setup();
    const item = (key: string) => ({ items: { data: [{ id: 'si_1', current_period_end: 1_769_078_400, price: { id: 'p', lookup_key: key } }] } });
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.created', 'active', 1_766_400_100, 'evt_i1', item('indie_monthly_eur'))), store);
    const up = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_200, 'evt_i2', item('pro_monthly_eur'))), store);
    expect(up).toMatchObject({ planBefore: 'indie', planAfter: 'pro' });
    expect(up).not.toHaveProperty('contract');
  });

  it('is idempotent: the same event id twice applies once', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    const again = await applyStripeEvent(ev(checkoutCompleted), store);
    expect(again.status).toBe('duplicate');
    expect(store.processed.size).toBe(1);
  });

  it('subscription.updated sets status, price, period end and cancel flag', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_100, 'evt_u1', { cancel_at_period_end: true })), store);
    expect(store.accounts.get(ACCOUNT)).toMatchObject({
      plan: 'pro',
      subscriptionStatus: 'active',
      priceLookupKey: 'pro_monthly_eur',
      currentPeriodEnd: '2026-01-22T10:40:00.000Z',
      cancelAtPeriodEnd: true,
    });
  });

  it('a portal cancellation that sets cancel_at (API 2025-03-31 and later) counts as cancelling at period end', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    // What the customer portal sends on 2026-03-25.dahlia: cancel_at = the period end, the flag stays false.
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_100, 'evt_portal', { cancel_at_period_end: false, cancel_at: 1_768_984_800 })), store);
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'pro', cancelAtPeriodEnd: true, currentPeriodEnd: '2026-01-21T08:40:00.000Z' });
    // Reactivating in the portal clears cancel_at again.
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_200, 'evt_reactivate', { cancel_at_period_end: false, cancel_at: null })), store);
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'pro', cancelAtPeriodEnd: false, currentPeriodEnd: '2026-01-22T10:40:00.000Z' });
  });

  it('finds the account by subscription metadata even before checkout.session.completed arrives', async () => {
    const store = setup();
    const out = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.created', 'active', 1_766_400_000)), store);
    expect(out).toMatchObject({ status: 'applied', planAfter: 'pro' });
    // The late checkout event keeps the subscription's status.
    await applyStripeEvent(ev(checkoutCompleted), store);
    expect(store.accounts.get(ACCOUNT)?.subscriptionStatus).toBe('active');
  });

  it('an older event delivered late does not roll the plan back', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_200, 'evt_new')), store);
    const late = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'incomplete', 1_766_400_100, 'evt_old')), store);
    expect(late).toMatchObject({ status: 'applied', stale: true, planAfter: 'pro' });
    expect(store.accounts.get(ACCOUNT)?.subscriptionStatus).toBe('active');
  });

  it('a subscription.created in the same second as the update that activated it does not undo it', async () => {
    const store = setup();
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_000, 'evt_u')), store);
    const late = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.created', 'incomplete', 1_766_400_000, 'evt_c')), store);
    expect(late).toMatchObject({ status: 'applied', stale: true });
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'pro', subscriptionStatus: 'active' });
  });

  it('subscription.deleted goes back to Free', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    const out = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.deleted', 'canceled', 1_766_500_000)), store);
    expect(out).toMatchObject({ planBefore: 'pro', planAfter: 'free' });
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'free', subscriptionStatus: 'canceled', stripeSubscriptionId: null, stripeCustomerId: 'cus_1' });
  });

  it('coming back after a cancellation turns Pro on again', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.deleted', 'canceled', 1_766_500_000)), store);
    const back = { ...checkoutCompleted, id: 'evt_checkout_2', created: 1_766_600_000, data: { object: { ...checkoutCompleted.data.object, subscription: 'sub_9' } } };
    expect(await applyStripeEvent(ev(back), store)).toMatchObject({ planBefore: 'free', planAfter: 'pro' });
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'pro', stripeSubscriptionId: 'sub_9', subscriptionStatus: 'active' });
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.created', 'active', 1_766_600_000, 'e9', { id: 'sub_9' })), store);
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'pro', stripeSubscriptionId: 'sub_9' });
  });

  it('unpaid falls back to Free; past_due keeps Pro', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'past_due', 1_766_400_100, 'e1')), store);
    expect(store.accounts.get(ACCOUNT)?.plan).toBe('pro');
    await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'unpaid', 1_766_400_200, 'e2')), store);
    expect(store.accounts.get(ACCOUNT)?.plan).toBe('free');
  });

  it('invoice.payment_failed marks past_due and reports it', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    const out = await applyStripeEvent(ev(paymentFailed), store);
    expect(out).toMatchObject({ status: 'applied', paymentFailed: true, planAfter: 'pro' });
    expect(store.accounts.get(ACCOUNT)?.subscriptionStatus).toBe('past_due');
  });

  it('a non-paying second subscription never replaces the paying one', async () => {
    const store = setup();
    await applyStripeEvent(ev(checkoutCompleted), store);
    await applyStripeEvent(ev({ ...subscriptionEvent('customer.subscription.updated', 'incomplete_expired', 1_766_400_300, 'e3'), data: { object: { ...subscriptionEvent('x', 'incomplete_expired', 0).data.object, id: 'sub_2' } } }), store);
    expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'pro', stripeSubscriptionId: 'sub_1' });
    await applyStripeEvent(ev({ ...subscriptionEvent('customer.subscription.deleted', 'canceled', 1_766_400_400, 'e4'), data: { object: { ...subscriptionEvent('x', 'canceled', 0).data.object, id: 'sub_2' } } }), store);
    expect(store.accounts.get(ACCOUNT)?.plan).toBe('pro');
  });

  it('ignores events it does not handle, and leaves unknown accounts unprocessed for a retry', async () => {
    const store = memoryBillingStore();
    expect((await applyStripeEvent(ev({ id: 'e', type: 'charge.succeeded', created: 1, data: { object: {} } }), store)).status).toBe('ignored');
    expect((await applyStripeEvent(ev(checkoutCompleted), store)).status).toBe('unknown_account');
    expect(store.processed.size).toBe(0);
  });

  it('an unknown account asks for a retry only while the event is young and names something', async () => {
    const store = memoryBillingStore();
    const created = checkoutCompleted.created;
    const at = (seconds: number) => () => (created + seconds) * 1000;
    expect(await applyStripeEvent(ev(checkoutCompleted), store, { now: at(60) })).toMatchObject({ status: 'unknown_account', retry: true });
    expect(await applyStripeEvent(ev(checkoutCompleted), store, { now: at(UNKNOWN_ACCOUNT_RETRY_SECONDS + 1) })).toMatchObject({ retry: false });
    const anonymous = { id: 'evt_x', type: 'invoice.payment_failed', created, data: { object: { id: 'in_1' } } };
    expect(await applyStripeEvent(ev(anonymous), store, { now: at(60) })).toMatchObject({ status: 'unknown_account', retry: false });
  });

  it('retryUnknownAccount', () => {
    const now = 1_000_000 * 1000;
    expect(retryUnknownAccount({ customerId: 'cus' }, 1_000_000 - 10, now)).toBe(true);
    expect(retryUnknownAccount({ accountId: 'a' }, 1_000_000 - 3599, now)).toBe(true);
    expect(retryUnknownAccount({ subscriptionId: 's' }, 1_000_000 - 3600, now)).toBe(false);
    expect(retryUnknownAccount({}, 1_000_000, now)).toBe(false);
    expect(retryUnknownAccount({ customerId: 'cus' }, 0, now)).toBe(false);
  });

  describe('a new Pro contract (the welcome mail)', () => {
    const priced = { start_date: 1_766_400_000, items: { data: [{ id: 'si_1', current_period_end: 1_769_078_400, price: { id: 'price_1', lookup_key: 'pro_monthly_eur', unit_amount: 1900, currency: 'eur', recurring: { interval: 'month' } } }] } };

    it('is reported once, by the first subscription event with the price, also after checkout came first', async () => {
      const store = setup();
      expect((await applyStripeEvent(ev(checkoutCompleted), store)) as { contract?: unknown }).not.toHaveProperty('contract');
      const first = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_100, 'evt_u1', priced)), store);
      expect(first).toMatchObject({
        status: 'applied',
        contract: { subscriptionId: 'sub_1', plan: 'pro', interval: 'month', amount: 1900, currency: 'eur', startedAt: '2025-12-22T10:40:00.000Z' },
      });
      expect(store.accounts.get(ACCOUNT)!.subscriptionStartedAt).toBe('2025-12-22T10:40:00.000Z');
      const renewal = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_769_078_500, 'evt_u2', priced)), store);
      expect(renewal).not.toHaveProperty('contract');
    });

    it('is reported when the subscription event comes first, not for an incomplete one', async () => {
      const store = setup();
      const incomplete = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.created', 'incomplete', 1_766_400_000, 'e1', priced)), store);
      expect(incomplete).not.toHaveProperty('contract');
      const active = await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_001, 'e2', priced)), store);
      expect(active).toMatchObject({ planBefore: 'free', planAfter: 'pro', contract: { subscriptionId: 'sub_1' } });
      expect(await applyStripeEvent(ev(checkoutCompleted), store)).not.toHaveProperty('contract');
    });

    it('a withdrawal (cancelled at once) moves the account to Free through subscription.deleted', async () => {
      const store = setup();
      await applyStripeEvent(ev(checkoutCompleted), store);
      await applyStripeEvent(ev(subscriptionEvent('customer.subscription.updated', 'active', 1_766_400_100, 'evt_u1', priced)), store);
      const deleted = subscriptionEvent('customer.subscription.deleted', 'canceled', 1_766_700_000, 'evt_d1', {
        ...priced,
        canceled_at: 1_766_700_000,
        ended_at: 1_766_700_000,
        cancellation_details: { reason: 'cancellation_requested' },
      });
      expect(await applyStripeEvent(ev(deleted), store)).toMatchObject({ status: 'applied', planBefore: 'pro', planAfter: 'free', stale: false });
      expect(store.accounts.get(ACCOUNT)).toMatchObject({ plan: 'free', subscriptionStatus: 'canceled', stripeSubscriptionId: null, subscriptionStartedAt: null, currentPeriodEnd: null });
    });
  });

  it('maps a renamed lookup key back to the catalogue', async () => {
    const store = setup();
    const e = subscriptionEvent('customer.subscription.created', 'active', 1_766_400_000, 'e5', {
      items: { data: [{ current_period_end: 1_769_078_400, price: { lookup_key: 'pro_y_custom' } }] },
    });
    await applyStripeEvent(ev(e), store, { lookupKeyOverrides: { pro_yearly_eur: 'pro_y_custom' } });
    expect(store.accounts.get(ACCOUNT)?.priceLookupKey).toBe('pro_yearly_eur');
  });
});
