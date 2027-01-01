import { MailError, memoryMailer } from '@iauti/platform-mail';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  billingEvents,
  createNotifier,
  decide,
  deliveryKey,
  emailChannel,
  memoryDirectory,
  memoryMailLedger,
  withdrawalMailer,
  type DomainEvent,
  type NotifyLog,
  type WithdrawalMail,
} from '../src';

const DASH = 'https://platform.iautilabs.com';
const owner = { userId: 'ann', email: 'ann@example.com', preferences: DEFAULT_PREFERENCES };
const directory = memoryDirectory({ accounts: { a1: { owner, projectSlug: 'suitcase' } } });
const name = (id: string) => (id === 'pro' ? 'Pro' : 'Free');
const contract = { subscriptionId: 'sub_1', plan: 'pro', interval: 'month' as const, amount: 1900, currency: 'eur', startedAt: '2026-12-20T09:00:00.000Z' };
const started: DomainEvent = { type: 'billing.pro_started', accountId: 'a1', subscriptionId: 'sub_1', planName: 'Pro', interval: 'month', amount: 1900, currency: 'eur', startedAt: '2026-12-20T09:00:00.000Z' };

function recordingLog() {
  const lines: string[] = [];
  const log: NotifyLog = { info: (e, f) => lines.push(`${e} ${JSON.stringify(f)}`), error: (e, f) => lines.push(`${e} ${JSON.stringify(f)}`) };
  return { lines, log };
}

describe('welcome to Pro (the contract confirmation)', () => {
  it('a new contract is a pro_started event instead of "plan changed"', () => {
    expect(billingEvents({ status: 'applied', type: 'customer.subscription.updated', accountId: 'a1', planBefore: 'free', planAfter: 'pro', contract }, name)).toEqual([started]);
    // checkout.session.completed turning Pro on first: the welcome follows with the subscription event.
    expect(billingEvents({ status: 'applied', type: 'checkout.session.completed', accountId: 'a1', planBefore: 'free', planAfter: 'pro' }, name)).toEqual([]);
    // Pro already on from checkout, the subscription event brings the price.
    expect(billingEvents({ status: 'applied', type: 'customer.subscription.updated', accountId: 'a1', planBefore: 'pro', planAfter: 'pro', contract }, name)).toEqual([started]);
    // Back on Pro after an unpaid spell (same subscription): the plan-changed mail as before.
    expect(billingEvents({ status: 'applied', type: 'customer.subscription.updated', accountId: 'a1', planBefore: 'free', planAfter: 'pro' }, name)).toEqual([
      { type: 'billing.plan_changed', accountId: 'a1', fromPlan: 'Free', toPlan: 'Pro' },
    ]);
    expect(billingEvents({ status: 'applied', accountId: 'a1', planBefore: 'pro', planAfter: 'pro', contract, stale: true }, name)).toEqual([]);
  });

  it('goes to the owner with the price, terms, billing link and the withdrawal deadline', () => {
    const d = decide(started, { account: { owner, projectSlug: 'suitcase' } }, { dashboardUrl: DASH });
    expect(d).toHaveLength(1);
    expect(d[0]!.message).toEqual({
      template: 'pro-welcome',
      params: {
        planName: 'Pro',
        interval: 'month',
        amount: 1900,
        currency: 'eur',
        startedAt: '2026-12-20T09:00:00.000Z',
        withdrawalDeadline: '2027-01-03T09:00:00.000Z',
        termsUrl: `${DASH}/terms`,
        billingUrl: `${DASH}/p/suitcase/billing`,
      },
    });
  });

  it('is sent once per subscription (the mail ledger)', async () => {
    expect(deliveryKey(started, { channel: 'email', recipient: owner }, new Date())).toBe('pro-welcome:a1:sub_1:email:ann');
    const { mailer, sent } = memoryMailer();
    const notifier = createNotifier({ directory, channels: [emailChannel(mailer)], dashboardUrl: DASH, ledger: memoryMailLedger(), log: recordingLog().log });
    await notifier.notify(started);
    await notifier.notify(started);
    expect(sent.map((m) => m.subject)).toEqual(['Welcome to IAUTI Platform Pro']);
    await notifier.notify({ ...started, subscriptionId: 'sub_2' });
    expect(sent).toHaveLength(2);
  });
});

describe('withdrawal mails', () => {
  const w: WithdrawalMail = {
    id: 'wd-1',
    accountId: 'a1',
    name: 'Ana Popescu',
    email: 'ana@example.org',
    plan: 'pro',
    interval: 'month',
    subscriptionStartedAt: '2026-12-20T09:00:00.000Z',
    receivedAt: '2026-12-23T09:00:00.000Z',
    refundAmount: 1655,
    currency: 'eur',
    refundId: 're_1',
  };

  function setup() {
    const { mailer, sent, transport } = memoryMailer();
    const ledger = memoryMailLedger();
    const { lines, log } = recordingLog();
    const send = withdrawalMailer({ mailer, ledger, directory, dashboardUrl: DASH, sellerEmail: 'hello@iautilabs.com', planName: name, log });
    return { send, sent, transport, ledger, lines };
  }

  it('confirms to the address given and copies the seller, once', async () => {
    const { send, sent, ledger } = setup();
    expect(await send(w)).toEqual({ delivered: 2, failed: 0, skipped: 0 });
    expect(sent.map((m) => [m.to[0]!.email, m.subject])).toEqual([
      ['ana@example.org', 'We received your withdrawal'],
      ['hello@iautilabs.com', 'Withdrawal received: IAUTI Platform Pro, monthly'],
    ]);
    expect(sent[0]!.text).toContain('Refund: €16.55');
    expect(sent[0]!.html).toContain(`href="${DASH}/p/suitcase/billing"`);
    expect(sent[1]!.replyTo).toEqual({ email: 'ana@example.org', name: 'Ana Popescu' });
    expect([...ledger.keys]).toEqual(['withdrawal:wd-1:customer', 'withdrawal:wd-1:seller']);
    expect(await send(w)).toEqual({ delivered: 0, failed: 0, skipped: 2 });
    expect(sent).toHaveLength(2);
  });

  it('confirms in the owner’s language; the seller’s copy stays English', async () => {
    const { mailer, sent } = memoryMailer();
    const german = memoryDirectory({ accounts: { a1: { owner: { ...owner, locale: 'de' }, projectSlug: 'suitcase' } } });
    const send = withdrawalMailer({ mailer, directory: german, dashboardUrl: DASH, sellerEmail: 'hello@iautilabs.com', planName: name, log: recordingLog().log });
    await send(w);
    expect(sent.map((m) => m.subject)).toEqual(['Wir haben Ihren Rücktritt erhalten', 'Withdrawal received: IAUTI Platform Pro, monthly']);
    expect(sent[0]!.text).toContain('Erstattung: 16,55\u00a0€');
  });

  it('a failed send is released for the next try; logs hold counts only', async () => {
    const { send, sent, transport, ledger, lines } = setup();
    transport.failWith(new MailError(502, 'brevo_error'));
    expect(await send(w)).toEqual({ delivered: 0, failed: 2, skipped: 0 });
    expect(ledger.keys.size).toBe(0);
    transport.failWith(null);
    expect(await send(w)).toMatchObject({ delivered: 2 });
    expect(sent).toHaveLength(2);
    expect(lines.join('\n')).not.toMatch(/Ana|example\.org|1655|16\.55/);
  });
});
