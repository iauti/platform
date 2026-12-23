import { MailError, memoryMailer } from '@iauti/platform-mail';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, createNotifier, deliveryKey, emailChannel, memoryDirectory, memoryMailLedger, rpcMailLedger, type DomainEvent, type MailLedger, type NotifyLog } from '../src';

const DASH = 'https://platform.iautilabs.com';
const member = (id: string) => ({ userId: id, email: `${id}@example.com`, preferences: DEFAULT_PREFERENCES });
const directory = memoryDirectory({
  projects: { p1: { name: 'Suitcase', slug: 'suitcase', members: [member('ann'), member('bob')] } },
  accounts: { a1: { owner: member('ann'), projectSlug: 'suitcase' } },
});
const quiet: NotifyLog = { info() {}, error() {} };
const NOW = new Date('2026-12-23T10:00:00Z');

function setup(ledger: MailLedger = memoryMailLedger()) {
  const { mailer, sent, transport } = memoryMailer();
  const notifier = createNotifier({ directory, channels: [emailChannel(mailer)], dashboardUrl: DASH, log: quiet, ledger, now: () => NOW });
  return { notifier, sent, transport, ledger };
}

describe('delivery keys', () => {
  const d = { channel: 'email' as const, recipient: member('ann') };
  it('name the mail kind, its subject and the period', () => {
    const keys = ([
      { type: 'feedback.received', projectId: 'p1', reportId: 'r1', kind: 'bug' },
      { type: 'thread.replied', projectId: 'p1', reportId: 'r1', messageId: 'm1' },
      { type: 'billing.plan_changed', accountId: 'a1', fromPlan: 'Free', toPlan: 'Pro' },
      { type: 'billing.payment_failed', accountId: 'a1' },
      { type: 'usage.near_limit', accountId: 'a1', used: 800, limit: 1000, level: 'near', planName: 'Free' },
    ] satisfies DomainEvent[]).map((e) => deliveryKey(e, d, NOW));
    expect(keys).toEqual([
      'feedback-received:p1:r1:email:ann',
      'thread-replied:p1:r1:m1:email:ann',
      'plan-changed:a1:Free>Pro:2026-12-23:email:ann',
      'payment-failed:a1:2026-12-23:email:ann',
      'usage-near-limit:a1:near:2026-12:email:ann',
    ]);
  });
  it('a reply without its message id has nothing to dedupe on', () => {
    expect(deliveryKey({ type: 'thread.replied', projectId: 'p1', reportId: 'r1' }, d, NOW)).toBeNull();
  });
});

describe('notifier with a ledger', () => {
  it('two racing triggers for the same mail send it once', async () => {
    const { notifier, sent } = setup();
    const event: DomainEvent = { type: 'billing.plan_changed', accountId: 'a1', fromPlan: 'Free', toPlan: 'Pro' };
    const [a, b] = await Promise.all([notifier.notify(event), notifier.notify(event)]);
    expect(sent).toHaveLength(1);
    expect(a.delivered + b.delivered).toBe(1);
    expect(a.skipped + b.skipped).toBe(1);
  });

  it('per recipient: each member gets their own mail once', async () => {
    const { notifier, sent } = setup();
    const event: DomainEvent = { type: 'feedback.received', projectId: 'p1', reportId: 'r1', kind: 'bug' };
    await notifier.notify(event);
    await notifier.notify(event);
    expect(sent.map((m) => m.to[0]!.email)).toEqual(['ann@example.com', 'bob@example.com']);
  });

  it('a failed send releases its key, so the next trigger tries again', async () => {
    const { notifier, sent, transport, ledger } = setup();
    transport.failWith(new MailError(503, 'unavailable'));
    const event: DomainEvent = { type: 'billing.payment_failed', accountId: 'a1' };
    expect(await notifier.notify(event)).toMatchObject({ failed: 1 });
    expect((ledger as ReturnType<typeof memoryMailLedger>).keys.size).toBe(0);
    transport.failWith(null);
    expect(await notifier.notify(event)).toMatchObject({ delivered: 1 });
    expect(sent).toHaveLength(1);
  });

  it('a ledger outage still sends (a duplicate beats a missed billing mail)', async () => {
    const broken: MailLedger = { claim: async () => { throw Object.assign(new Error('db'), { code: '08006' }); }, release: async () => {} };
    const { notifier, sent } = setup(broken);
    expect(await notifier.notify({ type: 'billing.payment_failed', accountId: 'a1' })).toMatchObject({ delivered: 1 });
    expect(sent).toHaveLength(1);
  });
});

describe('rpc mail ledger', () => {
  it('calls mail_claim and mail_release', async () => {
    const calls: [string, unknown][] = [];
    const ledger = rpcMailLedger({ rpc: async (fn, args) => (calls.push([fn, args]), { data: fn === 'mail_claim', error: null }) });
    expect(await ledger.claim('k', 'payment-failed')).toBe(true);
    await ledger.release('k');
    expect(calls).toEqual([['mail_claim', { p_key: 'k', p_kind: 'payment-failed' }], ['mail_release', { p_key: 'k' }]]);
  });
  it('errors carry the code only', async () => {
    const ledger = rpcMailLedger({ rpc: async () => ({ data: null, error: { code: '42501', message: 'detail' } }) });
    await expect(ledger.claim('k', 'x')).rejects.toThrow('mail_claim: 42501');
  });
});
