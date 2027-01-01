import { MailError, memoryMailer } from '@iauti/platform-mail';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  billingEvents,
  createNotifier,
  decide,
  dispatch,
  emailChannel,
  memoryDirectory,
  preferencesOf,
  rpcDirectory,
  type NotifyLog,
} from '../src';

const DASH = 'https://platform.iautilabs.com';
const member = (id: string, prefs = DEFAULT_PREFERENCES) => ({ userId: id, email: `${id}@example.com`, preferences: prefs });
const project = { name: 'Suitcase', slug: 'suitcase', members: [member('ann'), member('bob', { feedback: false, replies: true, usage: true })] };
const account = { owner: member('ann'), projectSlug: 'suitcase' };

function recordingLog() {
  const lines: string[] = [];
  const log: NotifyLog = { info: (e, f) => lines.push(`${e} ${JSON.stringify(f)}`), error: (e, f) => lines.push(`${e} ${JSON.stringify(f)}`) };
  return { lines, log };
}

describe('decide', () => {
  it('new feedback goes to members who keep it on, with report and settings links', () => {
    const d = decide({ type: 'feedback.received', projectId: 'p1', reportId: 'r 1', kind: 'bug' }, { project }, { dashboardUrl: DASH });
    expect(d.map((x) => [x.channel, x.recipient.userId])).toEqual([['email', 'ann']]);
    expect(d[0]!.message).toEqual({
      template: 'feedback-received',
      params: { projectName: 'Suitcase', kind: 'bug', reportUrl: `${DASH}/p/suitcase/feedback/r%201`, settingsUrl: `${DASH}/p/suitcase/settings#notifications` },
    });
  });
  it('replies follow their own toggle', () => {
    const d = decide({ type: 'thread.replied', projectId: 'p1', reportId: 'r1' }, { project }, { dashboardUrl: DASH });
    expect(d.map((x) => x.recipient.userId)).toEqual(['ann', 'bob']);
  });
  it('billing goes to the owner, always, linking the billing page', () => {
    const changed = decide({ type: 'billing.plan_changed', accountId: 'a1', fromPlan: 'Free', toPlan: 'Pro' }, { account }, { dashboardUrl: DASH });
    expect(changed).toHaveLength(1);
    expect(changed[0]!.message.params).toEqual({ fromPlan: 'Free', toPlan: 'Pro', billingUrl: `${DASH}/p/suitcase/billing` });
    const failed = decide({ type: 'billing.payment_failed', accountId: 'a1' }, { account: { owner: member('ann', { feedback: false, replies: false, usage: false }), projectSlug: null } }, { dashboardUrl: DASH });
    expect(failed[0]!.message).toEqual({ template: 'payment-failed', params: { billingUrl: `${DASH}/` } });
  });
  it('usage warnings go to the owner unless they switched them off', () => {
    const event = { type: 'usage.near_limit', accountId: 'a1', used: 1000, limit: 1000, level: 'over', planName: 'Free' } as const;
    const on = decide(event, { account }, { dashboardUrl: DASH });
    expect(on.map((x) => [x.topic, x.message.template])).toEqual([['usage', 'usage-near-limit']]);
    const off = decide(event, { account: { owner: member('ann', { ...DEFAULT_PREFERENCES, usage: false }), projectSlug: 'suitcase' } }, { dashboardUrl: DASH });
    expect(off).toEqual([]);
  });
  it('nobody to tell is no delivery', () => {
    expect(decide({ type: 'feedback.received', projectId: 'p', reportId: 'r', kind: 'bug' }, { project: null }, { dashboardUrl: DASH })).toEqual([]);
    expect(decide({ type: 'billing.payment_failed', accountId: 'a' }, { account: { owner: null, projectSlug: null } }, { dashboardUrl: DASH })).toEqual([]);
  });
});

describe('notifier', () => {
  it('sends mail through the Mailer port and logs counts only', async () => {
    const { mailer, sent } = memoryMailer();
    const { lines, log } = recordingLog();
    const notifier = createNotifier({ directory: memoryDirectory({ projects: { p1: project } }), channels: [emailChannel(mailer)], dashboardUrl: DASH, log });
    const out = await notifier.notify({ type: 'feedback.received', projectId: 'p1', reportId: 'r1', kind: 'idea' });
    expect(out).toEqual({ type: 'feedback.received', delivered: 1, failed: 0, skipped: 0 });
    expect(sent[0]).toMatchObject({ to: [{ email: 'ann@example.com' }], subject: 'New idea for Suitcase', tags: ['feedback-received', 'feedback'] });
    expect(lines.join('\n')).not.toMatch(/@|Suitcase/);
  });

  it('each member gets the mail in their own language', async () => {
    const { mailer, sent } = memoryMailer();
    const both = { ...project, members: [{ ...member('ann'), locale: 'de' as const }, { ...member('bob'), locale: 'en' as const }, member('cy')] };
    const notifier = createNotifier({ directory: memoryDirectory({ projects: { p1: both } }), channels: [emailChannel(mailer)], dashboardUrl: DASH, log: recordingLog().log });
    await notifier.notify({ type: 'feedback.received', projectId: 'p1', reportId: 'r1', kind: 'idea' });
    const byEmail = Object.fromEntries(sent.map((m) => [m.to[0]!.email, m.subject]));
    expect(byEmail).toEqual({ 'ann@example.com': 'Neue Idee für Suitcase', 'bob@example.com': 'New idea for Suitcase', 'cy@example.com': 'New idea for Suitcase' });
    expect(sent.find((m) => m.to[0]!.email === 'ann@example.com')!.html).toContain('<html lang="de">');
  });

  it('a mail outage is counted and logged without content, never thrown', async () => {
    const { mailer, transport } = memoryMailer();
    transport.failWith(new MailError(503, 'unavailable'));
    const { lines, log } = recordingLog();
    const notifier = createNotifier({ directory: memoryDirectory({ projects: { p1: project } }), channels: [emailChannel(mailer)], dashboardUrl: DASH, log });
    const out = await notifier.notify({ type: 'thread.replied', projectId: 'p1', reportId: 'r1' });
    expect(out).toMatchObject({ delivered: 0, failed: 2 });
    expect(lines[0]).toBe('notify.deliver {"type":"thread.replied","channel":"email","error":"unavailable"}');
    expect(lines.join('\n')).not.toContain('@example.com');
  });

  it('a directory failure is reported, not thrown', async () => {
    const { log, lines } = recordingLog();
    const notifier = createNotifier({
      directory: { project: async () => { throw Object.assign(new Error('db'), { code: '57014' }); }, account: async () => null },
      channels: [],
      dashboardUrl: DASH,
      log,
    });
    expect(await notifier.notify({ type: 'thread.replied', projectId: 'p', reportId: 'r' })).toMatchObject({ failed: 1 });
    expect(lines).toEqual(['notify.lookup {"type":"thread.replied","error":"57014"}']);
  });

  it('a channel without an adapter is skipped (the seam for push / webhook / Slack)', async () => {
    const notifier = createNotifier({ directory: memoryDirectory({ accounts: { a1: account } }), channels: [], dashboardUrl: DASH, log: recordingLog().log });
    expect(await notifier.notify({ type: 'billing.payment_failed', accountId: 'a1' })).toMatchObject({ skipped: 1 });
  });

  it('dispatch is fire and forget and hands the work to waitUntil', async () => {
    const { mailer, sent } = memoryMailer();
    const notifier = createNotifier({ directory: memoryDirectory({ accounts: { a1: account } }), channels: [emailChannel(mailer)], dashboardUrl: DASH, log: recordingLog().log });
    const kept: Promise<unknown>[] = [];
    const result = dispatch(notifier, [{ type: 'billing.payment_failed', accountId: 'a1' }], (p) => kept.push(p));
    expect(result).toBeUndefined();
    await Promise.all(kept);
    expect(sent).toHaveLength(1);
  });
});

describe('billing outcomes → events', () => {
  const name = (id: string) => (id === 'pro' ? 'Pro' : 'Free');
  it('plan change and payment failure', () => {
    expect(billingEvents({ status: 'applied', accountId: 'a', planBefore: 'free', planAfter: 'pro', paymentFailed: false }, name)).toEqual([
      { type: 'billing.plan_changed', accountId: 'a', fromPlan: 'Free', toPlan: 'Pro' },
    ]);
    expect(billingEvents({ status: 'applied', accountId: 'a', planBefore: 'pro', planAfter: 'pro', paymentFailed: true }, name)).toEqual([
      { type: 'billing.payment_failed', accountId: 'a' },
    ]);
  });
  it('nothing for duplicates, stale or unchanged events', () => {
    expect(billingEvents({ status: 'duplicate' }, name)).toEqual([]);
    expect(billingEvents({ status: 'applied', accountId: 'a', planBefore: 'pro', planAfter: 'free', stale: true }, name)).toEqual([]);
    expect(billingEvents({ status: 'applied', accountId: 'a', planBefore: 'pro', planAfter: 'pro' }, name)).toEqual([]);
  });
});

describe('preferences and the rpc directory', () => {
  it('defaults on; saved values win', () => {
    expect(preferencesOf(null)).toEqual({ feedback: true, replies: true, usage: true });
    expect(preferencesOf({ feedback: false, replies: null })).toEqual({ feedback: false, replies: true, usage: true });
  });
  it('reads members and the account owner from ops_api', async () => {
    const dir = rpcDirectory({
      rpc: async (fn) =>
        fn === 'notification_project'
          ? { data: [{ project_name: 'Suitcase', project_slug: 'suitcase', user_id: 'u1', email: 'a@x.io', feedback: null, replies: false }, { project_name: 'Suitcase', project_slug: 'suitcase', user_id: 'u2', email: null }], error: null }
          : { data: [{ owner_id: 'u1', email: 'a@x.io', project_slug: 'suitcase', usage: false, locale: 'de' }], error: null },
    });
    expect(await dir.project('p')).toEqual({ name: 'Suitcase', slug: 'suitcase', members: [{ userId: 'u1', email: 'a@x.io', preferences: { feedback: true, replies: false, usage: true }, locale: 'en' }] });
    expect(await dir.account('a')).toMatchObject({ owner: { userId: 'u1', preferences: { usage: false }, locale: 'de' }, projectSlug: 'suitcase' });
    const empty = rpcDirectory({ rpc: async () => ({ data: [], error: null }) });
    expect(await empty.project('p')).toBeNull();
    expect(await empty.account('a')).toBeNull();
  });
});
