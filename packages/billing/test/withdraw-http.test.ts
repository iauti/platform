import { describe, expect, it } from 'vitest';
import { createBillingHandler, fakePaymentProvider, memoryBillingStore, newAccount, type BillingLog, type SubscriptionDetails, type WithdrawalRecord } from '../src';
import { ACCOUNT } from './fixtures/events';

const URL_BASE = 'https://x.supabase.co/functions/v1/billing';
const DAY = 86_400;
const START = Date.UTC(2026, 11, 20, 9, 0, 0) / 1000; // 20 Dec 2026 09:00 UTC, Unix seconds

const subscription = (over: Partial<SubscriptionDetails> = {}): SubscriptionDetails => ({
  id: 'sub_1',
  status: 'active',
  startDate: START,
  periodStart: START,
  periodEnd: START + 31 * DAY,
  lookupKey: 'pro_monthly_eur',
  interval: 'month',
  latestInvoice: { id: 'in_1', paid: true, amountPaid: 1900, currency: 'eur', paymentIntentId: 'pi_1', chargeId: null },
  ...over,
});

function setup({ caller = { userId: 'user-1', email: 'owner@example.com' } as { userId: string; email: string | null } | null, at = START + 3 * DAY + 60, sub = subscription() as SubscriptionDetails | null } = {}) {
  const store = memoryBillingStore([newAccount(ACCOUNT, 'user-1', { plan: 'pro', stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1', subscriptionStatus: 'active', priceLookupKey: 'pro_monthly_eur' })]);
  const provider = fakePaymentProvider();
  if (sub) provider.subscriptions.set(sub.id, sub);
  const mailed: WithdrawalRecord[] = [];
  const logs: [string, Record<string, unknown> | undefined][] = [];
  const log: BillingLog = { info: (e, f) => void logs.push([e, f]), error: (e, f) => void logs.push([e, f]) };
  const clock = { now: at * 1000 };
  const handler = createBillingHandler({
    provider,
    store,
    authenticate: async () => caller,
    dashboardUrl: 'https://platform.example.com',
    now: () => clock.now,
    onWithdrawal: (w) => void mailed.push(w),
    log,
  });
  return { store, provider, handler, mailed, logs, clock };
}

const withdraw = (body: unknown = { name: 'Ana Popescu' }) => new Request(`${URL_BASE}/withdraw`, { method: 'POST', body: JSON.stringify(body) });

describe('POST /withdraw', () => {
  it('cancels at once, refunds pro rata, records it and mails the confirmation', async () => {
    const { handler, provider, store, mailed } = setup();
    const res = await handler(withdraw());
    expect(res.status).toBe(200);
    const out = await res.json();
    // Day 4 of 31 started: 1900 × 27/31 = 1654.84 → 1655
    expect(out).toEqual({
      repeated: false,
      withdrawal: {
        status: 'completed',
        receivedAt: new Date((START + 3 * DAY + 60) * 1000).toISOString(),
        plan: 'pro',
        interval: 'month',
        subscriptionStartedAt: new Date(START * 1000).toISOString(),
        name: 'Ana Popescu',
        email: 'owner@example.com',
        refundAmount: 1655,
        currency: 'eur',
      },
    });
    expect(provider.cancellations).toEqual([{ subscriptionId: 'sub_1', idempotencyKey: 'withdrawal-cancel-sub_1' }]);
    expect(provider.refunds).toEqual([
      { id: 're_1', paymentIntentId: 'pi_1', chargeId: null, amount: 1655, metadata: { account_id: ACCOUNT, reason: 'withdrawal' }, idempotencyKey: 'withdrawal-refund-sub_1' },
    ]);
    expect([...store.withdrawals.values()]).toEqual([expect.objectContaining({ accountId: ACCOUNT, subscriptionId: 'sub_1', status: 'completed', refundId: 're_1', refundAmount: 1655 })]);
    expect(mailed).toHaveLength(1);
    expect(mailed[0]).toMatchObject({ email: 'owner@example.com', name: 'Ana Popescu', refundAmount: 1655 });
    // The account itself moves to Free through the webhook (customer.subscription.deleted).
    expect(store.accounts.get(ACCOUNT)!.plan).toBe('pro');
  });

  it('uses the email the person entered', async () => {
    const { handler, mailed } = setup();
    await handler(withdraw({ name: 'Ana', email: 'ana@example.org' }));
    expect(mailed[0]!.email).toBe('ana@example.org');
  });

  it('is idempotent: a second call returns the first result and refunds nothing more', async () => {
    const { handler, provider, clock, mailed } = setup();
    const first = await (await handler(withdraw())).json();
    clock.now += 2 * DAY * 1000;
    const again = await handler(withdraw({ name: 'Someone Else' }));
    expect(again.status).toBe(200);
    const second = await again.json();
    expect(second.repeated).toBe(true);
    expect(second.withdrawal).toEqual(first.withdrawal);
    expect(provider.refunds).toHaveLength(1);
    expect(provider.cancellations).toHaveLength(1);
    // The confirmation hook runs again; the mail ledger keeps it to one mail.
    expect(mailed).toHaveLength(2);
  });

  it('after the webhook cleared the subscription, a repeat still returns the first result', async () => {
    const { handler, store } = setup();
    const first = await (await handler(withdraw())).json();
    await store.updateAccount(ACCOUNT, { plan: 'free', stripeSubscriptionId: null, subscriptionStatus: 'canceled' });
    const again = await handler(withdraw());
    expect(again.status).toBe(200);
    expect((await again.json()).withdrawal).toEqual(first.withdrawal);
  });

  it('finishes a withdrawal that failed half-way, with the first time it was received', async () => {
    const { handler, provider, store, clock } = setup();
    const createRefund = provider.createRefund;
    provider.createRefund = async () => {
      throw Object.assign(new Error('down'), { name: 'NetworkError' });
    };
    expect((await handler(withdraw())).status).toBe(500);
    expect([...store.withdrawals.values()][0]!.status).toBe('pending');
    provider.createRefund = createRefund;
    clock.now += 2 * DAY * 1000; // later, but the refund is for the time it was received
    const res = await handler(withdraw({ name: 'Changed' }));
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out.withdrawal).toMatchObject({ name: 'Ana Popescu', refundAmount: 1655 });
    // Stripe already shows the subscription canceled: it is not cancelled twice.
    expect(provider.cancellations).toHaveLength(1);
    expect(provider.refunds).toHaveLength(1);
  });

  it('is open on day 14 and refused after it', async () => {
    const open = setup({ at: START + 14 * DAY });
    expect((await open.handler(withdraw())).status).toBe(200);
    // 1900 × 17/31 = 1041.94 → 1042
    expect(open.provider.refunds[0]!.amount).toBe(1042);

    const late = setup({ at: START + 14 * DAY + 1 });
    const res = await late.handler(withdraw());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'withdrawal_period_over' });
    expect(late.provider.cancellations).toEqual([]);
    expect(late.store.withdrawals.size).toBe(0);
  });

  it('the window counts from the subscription start, not the current period', async () => {
    const { handler } = setup({ sub: subscription({ startDate: START - 40 * DAY }) });
    expect(await (await handler(withdraw())).json()).toEqual({ error: 'withdrawal_period_over' });
  });

  it('refuses without a subscription', async () => {
    const none = setup({ sub: null });
    await none.store.updateAccount(ACCOUNT, { plan: 'free', stripeSubscriptionId: null });
    const res = await none.handler(withdraw());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'no_subscription' });

    const unknown = setup({ sub: null });
    expect(await (await unknown.handler(withdraw())).json()).toEqual({ error: 'no_subscription' });

    const ended = setup({ sub: subscription({ status: 'canceled' }) });
    expect(await (await ended.handler(withdraw())).json()).toEqual({ error: 'no_subscription' });
  });

  it('needs a signed-in caller, and acts on their own account only', async () => {
    expect((await setup({ caller: null }).handler(withdraw())).status).toBe(401);
    // A member of the owner's apps has an account of their own, without the subscription.
    const member = setup({ caller: { userId: 'member-1', email: 'member@example.com' } });
    const res = await member.handler(withdraw());
    expect(res.status).toBe(409);
    expect(member.provider.cancellations).toEqual([]);
  });

  it('asks for a name and a valid email', async () => {
    const { handler, provider } = setup();
    expect(await (await handler(withdraw({}))).json()).toEqual({ error: 'name_required' });
    expect(await (await handler(withdraw({ name: 'Ana', email: 'nope' }))).json()).toEqual({ error: 'email_invalid' });
    expect(provider.cancellations).toEqual([]);
  });

  it('a free first invoice is cancelled without a refund', async () => {
    const { handler, provider } = setup({ sub: subscription({ latestInvoice: { id: 'in_0', paid: true, amountPaid: 0, currency: 'eur', paymentIntentId: null, chargeId: null } }) });
    const out = await (await handler(withdraw())).json();
    expect(out.withdrawal).toMatchObject({ status: 'completed', refundAmount: 0 });
    expect(provider.cancellations).toHaveLength(1);
    expect(provider.refunds).toEqual([]);
  });

  it('logs codes and counts, never the name, email or amount', async () => {
    const { handler, logs } = setup();
    await handler(withdraw({ name: 'Ana Popescu', email: 'ana@example.org' }));
    const text = JSON.stringify(logs);
    expect(logs.map(([e]) => e)).toContain('billing.withdraw');
    expect(text).not.toMatch(/Ana|example\.org|1655|1900/);
  });

  it('a failing confirmation does not undo the withdrawal', async () => {
    const store = memoryBillingStore([newAccount(ACCOUNT, 'user-1', { plan: 'pro', stripeSubscriptionId: 'sub_1', subscriptionStatus: 'active' })]);
    const provider = fakePaymentProvider();
    provider.subscriptions.set('sub_1', subscription());
    const errors: string[] = [];
    const handler = createBillingHandler({
      provider,
      store,
      authenticate: async () => ({ userId: 'user-1', email: 'owner@example.com' }),
      dashboardUrl: 'https://platform.example.com',
      now: () => (START + DAY) * 1000,
      onWithdrawal: async () => {
        throw Object.assign(new Error('x'), { code: 'brevo_error' });
      },
      log: { info() {}, error: (e) => void errors.push(e) },
    });
    expect((await handler(withdraw())).status).toBe(200);
    expect(errors).toEqual(['billing.withdraw.mail']);
  });
});
