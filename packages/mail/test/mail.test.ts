import { colors } from '@iauti/platform-theme';
import { describe, expect, it } from 'vitest';
import { MailError, brand, brevoPayload, brevoTransport, createMailer, escapeHtml, memoryMailer, renderTemplate, templates, type TemplateId } from '../src';

const SAMPLE: { [T in TemplateId]: Parameters<(typeof templates)[T]>[0] } = {
  'feedback-received': { projectName: 'Suitcase', kind: 'bug', reportUrl: 'https://platform.iautilabs.com/p/suitcase/feedback/r1', settingsUrl: 'https://platform.iautilabs.com/p/suitcase/settings' },
  'thread-replied': { projectName: 'Suitcase', reportUrl: 'https://platform.iautilabs.com/p/suitcase/feedback/r1', settingsUrl: 'https://platform.iautilabs.com/p/suitcase/settings' },
  'plan-changed': { fromPlan: 'Free', toPlan: 'Pro', billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing' },
  'payment-failed': { billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing' },
  'usage-near-limit': { used: 912, limit: 1000, level: 'near', planName: 'Free', billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing' },
  'team-invite': { projectName: 'Suitcase', inviterEmail: 'ann@example.com', acceptUrl: 'https://platform.iautilabs.com/invite/abc', expiresInDays: 7 },
};

describe('templates', () => {
  it.each(Object.keys(SAMPLE) as TemplateId[])('%s renders subject, html and text', (id) => {
    const r = renderTemplate(id, SAMPLE[id] as never);
    expect(r.subject.length).toBeGreaterThan(5);
    expect(r.html).toMatch(/^<!doctype html>/);
    expect(r.html).toContain('IAUTI Platform');
    expect(r.html).toContain('color-scheme" content="light"');
    expect(r.text).not.toMatch(/<[a-z]/i);
    expect(r.text.endsWith('\n')).toBe(true);
  });

  it('team invite names the app and who invited, and links to the accept page', () => {
    const r = renderTemplate('team-invite', SAMPLE['team-invite']);
    expect(r.subject).toBe('You are invited to Suitcase on IAUTI Platform');
    expect(r.html).toContain('href="https://platform.iautilabs.com/invite/abc"');
    expect(r.text).toContain('ann@example.com invited you');
    expect(r.text).toContain('expires in 7 days');
    expect(renderTemplate('team-invite', { ...SAMPLE['team-invite'], inviterEmail: null, projectName: '<b>x</b>' }).html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('feedback mail names the kind and links to the report, with an opt-out link', () => {
    const r = renderTemplate('feedback-received', SAMPLE['feedback-received']);
    expect(r.subject).toBe('New bug report for Suitcase');
    expect(r.html).toContain('href="https://platform.iautilabs.com/p/suitcase/feedback/r1"');
    expect(r.text).toContain('Change notifications: https://platform.iautilabs.com/p/suitcase/settings');
  });

  it('escapes params and refuses non-http links', () => {
    const r = renderTemplate('feedback-received', { ...SAMPLE['feedback-received'], projectName: '<b>"x"</b>', reportUrl: 'javascript:alert(1)' });
    expect(r.html).not.toContain('<b>"x"</b>');
    expect(r.html).toContain('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    expect(r.html).not.toContain('javascript:');
    expect(escapeHtml(`a&'b`)).toBe('a&amp;&#39;b');
  });

  it('usage mail says nothing stops', () => {
    const over = renderTemplate('usage-near-limit', { ...SAMPLE['usage-near-limit'], used: 1200, level: 'over' });
    expect(over.subject).toBe('Your apps reached the Free install limit');
    expect(over.text).toContain('1,200 monthly active installs');
    expect(over.text).toContain('Nothing stops');
  });
});

describe('brand', () => {
  it('uses the theme’s colours', () => {
    for (const [name, value] of Object.entries(brand.colors)) expect([name, value]).toEqual([name, (colors as Record<string, string>)[name]]);
  });
  it('sends as no-reply@iautilabs.com, replies go to support', () => {
    expect(brand.from.email).toBe('no-reply@iautilabs.com');
    expect(brand.replyTo.email).toBe('support@iautilabs.com');
  });
});

describe('mailer', () => {
  it('renders the template and records it in the fake', async () => {
    const { mailer, sent } = memoryMailer();
    const out = await mailer.send({ to: { email: 'dev@example.com' }, template: 'payment-failed', params: SAMPLE['payment-failed'], tags: ['billing'] });
    expect(out.messageId).toBe('memory-1');
    expect(sent[0]).toMatchObject({ from: brand.from, replyTo: brand.replyTo, to: [{ email: 'dev@example.com' }], tags: ['payment-failed', 'billing'] });
  });
  it('drops invalid addresses; none left is an error', async () => {
    const { mailer, sent } = memoryMailer();
    await mailer.send({ to: [{ email: 'nope' }, { email: 'ok@example.com' }], template: 'payment-failed', params: SAMPLE['payment-failed'] });
    expect(sent[0]!.to).toEqual([{ email: 'ok@example.com' }]);
    await expect(mailer.send({ to: { email: 'nope' }, template: 'payment-failed', params: SAMPLE['payment-failed'] })).rejects.toMatchObject({ code: 'no_recipient' });
  });
  it('the fake can fail like an outage', async () => {
    const { mailer, transport } = memoryMailer();
    transport.failWith(new MailError(503, 'unavailable'));
    await expect(mailer.send({ to: { email: 'a@b.co' }, template: 'payment-failed', params: SAMPLE['payment-failed'] })).rejects.toBeInstanceOf(MailError);
  });
});

describe('brevo adapter', () => {
  it('posts the transactional payload with the api-key header', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ messageId: '<abc@smtp-relay.mailin.fr>' }), { status: 201 });
    }) as unknown as typeof globalThis.fetch;
    const mailer = createMailer({ transport: brevoTransport({ apiKey: 'xkeysib-test', fetch }) });
    const out = await mailer.send({ to: { email: 'dev@example.com', name: 'Dev' }, template: 'plan-changed', params: SAMPLE['plan-changed'] });
    expect(out.messageId).toBe('<abc@smtp-relay.mailin.fr>');
    expect(calls[0]!.url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((calls[0]!.init.headers as Record<string, string>)['api-key']).toBe('xkeysib-test');
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body).toMatchObject({
      sender: { email: 'no-reply@iautilabs.com', name: 'IAUTI Platform' },
      to: [{ email: 'dev@example.com', name: 'Dev' }],
      replyTo: { email: 'support@iautilabs.com' },
      subject: 'Your IAUTI Platform plan is now Pro',
      tags: ['plan-changed'],
    });
    expect(body.htmlContent).toContain('<!doctype html>');
    expect(body.textContent).toContain('See billing');
  });

  it('errors carry the status and code only', async () => {
    const fetch = (async () => new Response(JSON.stringify({ code: 'unauthorized', message: 'Key not found: xkeysib-…' }), { status: 401 })) as unknown as typeof globalThis.fetch;
    const t = brevoTransport({ apiKey: 'k', fetch });
    const err = await t.deliver({ from: brand.from, replyTo: brand.replyTo, to: [{ email: 'a@b.co' }], subject: 's', html: 'h', text: 't', tags: [] }).catch((e) => e);
    expect(err).toBeInstanceOf(MailError);
    expect(err.message).toBe('mail delivery failed: unauthorized (401)');
    const offline = brevoTransport({ apiKey: 'k', fetch: (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof globalThis.fetch });
    await expect(offline.deliver({} as never)).rejects.toMatchObject({ code: 'network' });
    await expect(brevoTransport({ apiKey: '' }).deliver({} as never)).rejects.toMatchObject({ code: 'not_configured' });
  });

  it('maps addresses one to one', () => {
    expect(brevoPayload({ from: brand.from, replyTo: brand.replyTo, to: [{ email: 'x@y.z' }], subject: 's', html: 'h', text: 't', tags: ['a'] })).toEqual({
      sender: brand.from, to: [{ email: 'x@y.z' }], replyTo: brand.replyTo, subject: 's', htmlContent: 'h', textContent: 't', tags: ['a'],
    });
  });
});
