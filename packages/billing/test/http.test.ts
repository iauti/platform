import { describe, expect, it } from 'vitest';
import { createBillingHandler, fakePaymentProvider, memoryBillingStore, newAccount, safeReturnPath, signStripePayload, type BillingOutcome } from '../src';
import { ACCOUNT, checkoutCompleted, paymentFailed } from './fixtures/events';

const URL_BASE = 'https://x.supabase.co/functions/v1/billing';

function setup(caller: { userId: string; email: string | null } | null = { userId: 'user-1', email: 'owner@example.com' }) {
  const store = memoryBillingStore([newAccount(ACCOUNT, 'user-1')]);
  const provider = fakePaymentProvider({ webhookSecret: 'whsec_t' });
  const outcomes: BillingOutcome[] = [];
  const handler = createBillingHandler({
    provider,
    store,
    authenticate: async () => caller,
    dashboardUrl: 'https://platform.example.com',
    onOutcome: (o) => void outcomes.push(o),
  });
  return { store, provider, outcomes, handler };
}

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${URL_BASE}${path}`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });

describe('billing handler', () => {
  it('checkout: the caller’s account, the yearly key, return urls in the dashboard', async () => {
    const { handler, provider } = setup();
    const res = await handler(post('/checkout', { interval: 'year', returnPath: '/p/suitcase/billing' }));
    expect(res.status).toBe(200);
    expect((await res.json()).url).toMatch(/^https:\/\/checkout\.stripe\.test/);
    expect(provider.checkouts[0]).toEqual({
      accountId: ACCOUNT,
      customerId: null,
      email: 'owner@example.com',
      lookupKey: 'pro_yearly_eur',
      plan: 'pro',
      planName: 'Pro',
      successUrl: 'https://platform.example.com/p/suitcase/billing?checkout=success',
      cancelUrl: 'https://platform.example.com/p/suitcase/billing?checkout=cancelled',
      termsUrl: 'https://platform.example.com/terms',
    });
  });

  it('checkout sells the plan asked for, and refuses Free or an unknown plan', async () => {
    const { handler, provider } = setup();
    expect((await handler(post('/checkout', { plan: 'indie', interval: 'month' }))).status).toBe(200);
    expect((await handler(post('/checkout', { plan: 'studio', interval: 'year' }))).status).toBe(200);
    expect(provider.checkouts.map((c) => [c.lookupKey, c.plan, c.planName])).toEqual([
      ['indie_monthly_eur', 'indie', 'Indie'],
      ['studio_yearly_eur', 'studio', 'Studio'],
    ]);
    for (const plan of ['free', 'gold', 7]) expect((await handler(post('/checkout', { plan }))).status).toBe(400);
  });

  it('a paying account changes plan in the portal, not with a second subscription', async () => {
    const { handler, store, provider } = setup();
    await store.updateAccount(ACCOUNT, { plan: 'indie', stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1', subscriptionStatus: 'active' });
    const same = await handler(post('/checkout', { plan: 'indie' }));
    expect(same.status).toBe(409);
    expect(await same.json()).toEqual({ error: 'already_on_plan' });
    const up = await handler(post('/checkout', { plan: 'pro', returnPath: '/p/suitcase/billing' }));
    expect(await up.json()).toEqual({ url: 'https://billing.stripe.test/p/1', portal: true });
    expect(provider.checkouts).toEqual([]);
    expect(provider.portals[0]).toEqual({ customerId: 'cus_1', returnUrl: 'https://platform.example.com/p/suitcase/billing', updateSubscriptionId: 'sub_1' });
  });

  it.each(['past_due', 'unpaid', 'incomplete', 'paused'] as const)('checkout with a %s subscription opens the portal instead', async (status) => {
    const { handler, store, provider } = setup();
    await store.updateAccount(ACCOUNT, { plan: status === 'past_due' ? 'pro' : 'free', stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1', subscriptionStatus: status });
    const res = await handler(post('/checkout', { interval: 'month', returnPath: '/p/suitcase/billing' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://billing.stripe.test/p/1', portal: true });
    expect(provider.checkouts).toEqual([]);
    expect(provider.portals[0]).toEqual({ customerId: 'cus_1', returnUrl: 'https://platform.example.com/p/suitcase/billing' });
  });

  it('checkout after an expired or cancelled subscription starts a new one', async () => {
    const { handler, store, provider } = setup();
    for (const status of ['incomplete_expired', 'canceled'] as const) {
      await store.updateAccount(ACCOUNT, { plan: 'free', stripeCustomerId: 'cus_1', stripeSubscriptionId: status === 'canceled' ? null : 'sub_old', subscriptionStatus: status });
      expect((await handler(post('/checkout', {}))).status).toBe(200);
    }
    expect(provider.checkouts.map((c) => c.customerId)).toEqual(['cus_1', 'cus_1']);
    expect(provider.portals).toEqual([]);
  });

  it('a subscription needing attention without a customer is refused', async () => {
    const { handler, store } = setup();
    await store.updateAccount(ACCOUNT, { stripeSubscriptionId: 'sub_1', subscriptionStatus: 'unpaid' });
    const res = await handler(post('/checkout', {}));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'subscription_needs_attention' });
  });

  it('checkout and portal need a signed-in caller', async () => {
    const { handler } = setup(null);
    expect((await handler(post('/checkout', {}))).status).toBe(401);
    expect((await handler(post('/portal', {}))).status).toBe(401);
  });

  it('a new user gets a Free account on first use', async () => {
    const { handler, store, provider } = setup({ userId: 'user-new', email: null });
    expect((await handler(post('/checkout', {}))).status).toBe(200);
    expect([...store.accounts.values()].find((a) => a.ownerId === 'user-new')?.plan).toBe('free');
    expect(provider.checkouts[0]?.lookupKey).toBe('pro_monthly_eur');
  });

  it('portal needs a Stripe customer', async () => {
    const { handler, store } = setup();
    expect((await handler(post('/portal', {}))).status).toBe(409);
    await store.updateAccount(ACCOUNT, { stripeCustomerId: 'cus_1' });
    const res = await handler(post('/portal', { returnPath: '//evil.example.com' }));
    expect(res.status).toBe(200);
  });

  it('webhook: verifies, applies, reports outcomes; duplicates are 200 and not re-reported', async () => {
    const { handler, store, outcomes } = setup();
    const body = JSON.stringify(checkoutCompleted);
    const sig = await signStripePayload(body, 'whsec_t');
    const first = await handler(post('/webhook', body, { 'stripe-signature': sig }));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ received: true, status: 'applied' });
    expect(store.accounts.get(ACCOUNT)?.plan).toBe('pro');
    const again = await handler(post('/webhook', body, { 'stripe-signature': sig }));
    expect(await again.json()).toEqual({ received: true, status: 'duplicate' });
    const failedBody = JSON.stringify(paymentFailed);
    await handler(post('/webhook', failedBody, { 'stripe-signature': await signStripePayload(failedBody, 'whsec_t') }));
    expect(outcomes.map((o) => o.status === 'applied' && [o.type, o.planAfter, o.paymentFailed])).toEqual([
      ['checkout.session.completed', 'pro', false],
      ['invoice.payment_failed', 'pro', true],
    ]);
  });

  it('webhook: an unknown account is logged; 503 while a retry can find it, 200 after', async () => {
    const store = memoryBillingStore();
    const outcomes: BillingOutcome[] = [];
    let now = checkoutCompleted.created * 1000 + 60_000;
    const handler = createBillingHandler({
      provider: fakePaymentProvider({ webhookSecret: 'w' }),
      store,
      authenticate: async () => null,
      dashboardUrl: 'https://d',
      now: () => now,
      onOutcome: (o) => void outcomes.push(o),
    });
    const body = JSON.stringify(checkoutCompleted);
    // Signatures are checked against the real clock; the event's age against `now`.
    const send = async () => handler(post('/webhook', body, { 'stripe-signature': await signStripePayload(body, 'w') }));
    const young = await send();
    expect(young.status).toBe(503);
    expect(await young.json()).toEqual({ error: 'unknown_account', retry: true });
    now += 2 * 3600_000;
    const old = await send();
    expect(old.status).toBe(200);
    expect(await old.json()).toEqual({ received: true, status: 'unknown_account' });
    expect(store.unknown.get(checkoutCompleted.id)).toEqual({ type: 'checkout.session.completed', attempts: 2 });
    expect(store.processed.size).toBe(0);
    expect(outcomes).toEqual([]);
  });

  it('webhook: a failing unknown-account log still answers', async () => {
    const store = memoryBillingStore();
    store.recordUnknown = async () => {
      throw Object.assign(new Error('db down'), { code: '08006' });
    };
    const handler = createBillingHandler({ provider: fakePaymentProvider({ webhookSecret: 'w' }), store, authenticate: async () => null, dashboardUrl: 'https://d' });
    const body = JSON.stringify(checkoutCompleted);
    const res = await handler(post('/webhook', body, { 'stripe-signature': await signStripePayload(body, 'w') }));
    expect(res.status).toBe(200);
  });

  it('webhook: a bad signature is 400 and changes nothing', async () => {
    const { handler, store } = setup();
    const res = await handler(post('/webhook', JSON.stringify(checkoutCompleted), { 'stripe-signature': 't=1,v1=00' }));
    expect(res.status).toBe(400);
    expect(store.accounts.get(ACCOUNT)?.plan).toBe('free');
  });

  it('a failing notifier never fails the webhook', async () => {
    const store = memoryBillingStore([newAccount(ACCOUNT, 'user-1')]);
    const handler = createBillingHandler({
      provider: fakePaymentProvider({ webhookSecret: 'w' }),
      store,
      authenticate: async () => null,
      dashboardUrl: 'https://d',
      onOutcome: () => {
        throw new Error('mail down');
      },
    });
    const body = JSON.stringify(checkoutCompleted);
    const res = await handler(post('/webhook', body, { 'stripe-signature': await signStripePayload(body, 'w') }));
    expect(res.status).toBe(200);
  });

  it('routes: POST only, unknown paths 404', async () => {
    const { handler } = setup();
    expect((await handler(new Request(`${URL_BASE}/checkout`))).status).toBe(405);
    expect((await handler(post('/nope', {}))).status).toBe(404);
  });

  it('return paths stay inside the dashboard', () => {
    expect(safeReturnPath('/p/a/billing?x=1')).toBe('/p/a/billing?x=1');
    for (const bad of ['//evil.com', 'https://evil.com', '/\\evil', 'billing', 42]) expect(safeReturnPath(bad)).toBe('/');
  });
});
