import { colors } from '@iauti/platform-theme';
import { describe, expect, it } from 'vitest';
import { MAIL_LOCALES, MailError, brand, mailLocale, brevoPayload, brevoTransport, createMailer, escapeHtml, formatDate, formatDateTime, formatMoney, memoryMailer, renderTemplate, templates, type TemplateId } from '../src';

const SAMPLE: { [T in TemplateId]: Parameters<(typeof templates)[T]>[0] } = {
  'feedback-received': { projectName: 'Suitcase', kind: 'bug', reportUrl: 'https://platform.iautilabs.com/p/suitcase/feedback/r1', settingsUrl: 'https://platform.iautilabs.com/p/suitcase/settings' },
  'thread-replied': { projectName: 'Suitcase', reportUrl: 'https://platform.iautilabs.com/p/suitcase/feedback/r1', settingsUrl: 'https://platform.iautilabs.com/p/suitcase/settings' },
  'plan-changed': { fromPlan: 'Free', toPlan: 'Pro', billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing' },
  'payment-failed': { billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing' },
  'usage-near-limit': { used: 912, limit: 1000, level: 'near', planName: 'Free', billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing' },
  'team-invite': { projectName: 'Suitcase', inviterEmail: 'ann@example.com', acceptUrl: 'https://platform.iautilabs.com/invite/abc', expiresInDays: 7 },
  'pro-welcome': {
    planName: 'Pro', interval: 'month', amount: 1900, currency: 'eur', startedAt: '2026-12-20T09:00:00Z', withdrawalDeadline: '2027-01-03T09:00:00Z',
    termsUrl: 'https://platform.iautilabs.com/terms', billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing',
  },
  'withdrawal-confirmation': {
    name: 'Ana Popescu', planName: 'Pro', interval: 'month', startedAt: '2026-12-20T09:00:00Z', receivedAt: '2026-12-23T09:00:00Z', refundAmount: 1655, currency: 'eur',
    billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing',
  },
  'withdrawal-received': {
    name: 'Ana Popescu', email: 'ana@example.com', accountId: 'acct-1', refundId: 're_1', planName: 'Pro', interval: 'year', startedAt: '2026-12-20T09:00:00Z',
    receivedAt: '2026-12-23T09:00:00Z', refundAmount: 18844, currency: 'eur', billingUrl: 'https://platform.iautilabs.com/p/suitcase/billing',
  },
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

  it('usage mail on a plan with screenshots or cloud push says what pauses and when', () => {
    const over = renderTemplate('usage-near-limit', { ...SAMPLE['usage-near-limit'], planName: 'Pro', used: 26000, limit: 25000, level: 'over', pauses: true });
    expect(over.text).toContain('screenshots with feedback and IAUTI Cloud push pause');
    expect(over.text).toContain('7 days');
  });
});

/** Sentences of the English mails; none may be left in the German ones. */
const ENGLISH = /\b(the|you|your|and|with|from|this|is|are|was|were|has|have|for|to|of|on|it|we|our|keep|open|see|new)\b/i;
/** Words German mails keep: names, URLs, the brand and product words the dashboard keeps too. */
const KEEP = /https?:\/\/\S+|[\w.+-]+@[\w.-]+|IAUTI(-| )(Platform|Cloud)|IG Next e\.U\.|Vorgartenstraße 120B\/18|Check-ins|Update(-Prüfungen|-Regeln)|Feedback|Push|Free|Pro|Stripe|Suitcase|Ana Popescu|acct-1|re_1/g;

describe('languages', () => {
  it.each(MAIL_LOCALES.flatMap((l) => (Object.keys(SAMPLE) as TemplateId[]).map((id) => [id, l] as const)))('%s renders in %s', (id, locale) => {
    const r = renderTemplate(id, SAMPLE[id] as never, locale);
    expect(r.html).toContain(`<html lang="${locale}">`);
    expect(r.subject.length).toBeGreaterThan(5);
    expect(r.text.endsWith('\n')).toBe(true);
    if (locale === 'de') {
      const en = renderTemplate(id, SAMPLE[id] as never, 'en');
      expect(r.subject).not.toBe(en.subject);
      for (const line of r.text.split('\n').filter(Boolean)) {
        expect([line, ENGLISH.test(line.replace(KEEP, ''))]).toEqual([line, false]);
      }
    }
  });

  it('English is the default', () => {
    expect(renderTemplate('payment-failed', SAMPLE['payment-failed'])).toEqual(renderTemplate('payment-failed', SAMPLE['payment-failed'], 'en'));
  });

  it('German dates, amounts and the withdrawal button as the German dashboard words them', () => {
    const r = renderTemplate('pro-welcome', SAMPLE['pro-welcome'], 'de');
    expect(r.subject).toBe('Willkommen bei IAUTI Platform Pro');
    expect(r.text).toContain('Tarif: IAUTI Platform Pro, monatlich, 19,00\u00a0€ pro Monat, inkl. USt. Beginn: 20. Dezember 2026.');
    expect(r.text).toContain('bis 3. Januar 2027, 10:00 MEZ,');
    expect(r.text).toContain('„Hier vom Vertrag zurücktreten“');
    expect(r.text).toContain('Verkäufer: IG Next e.U., Vorgartenstraße 120B/18, 1020 Wien, Österreich, hello@iautilabs.com.');
    expect(r.text).not.toMatch(/Widerruf/);
    const w = renderTemplate('withdrawal-confirmation', SAMPLE['withdrawal-confirmation'], 'de');
    expect(w.subject).toBe('Wir haben Ihren Rücktritt erhalten');
    expect(w.text).toContain('Rücktritt erhalten: 23. Dezember 2026, 10:00 MEZ.');
    expect(w.text).toContain('Erstattung: 16,55\u00a0€');
    expect(w.text).not.toMatch(/Widerruf/);
    const u = renderTemplate('usage-near-limit', { ...SAMPLE['usage-near-limit'], used: 1200, level: 'over' }, 'de');
    expect(u.text).toContain('1.200 monatlich aktive Installationen');
    expect(renderTemplate('feedback-received', { ...SAMPLE['feedback-received'], kind: 'praise' }, 'de').subject).toBe('Neues Lob für Suitcase');
    expect(renderTemplate('team-invite', { ...SAMPLE['team-invite'], expiresInDays: 1 }, 'de').text).toContain('läuft in 1 Tag ab');
  });

  it('the mailer sends in the recipient’s language', async () => {
    const { mailer, sent } = memoryMailer();
    await mailer.send({ to: { email: 'dev@example.com' }, template: 'payment-failed', params: SAMPLE['payment-failed'], locale: 'de' });
    expect(sent[0]!.subject).toBe('Ihre Zahlung für IAUTI Platform ist nicht durchgegangen');
    expect(sent[0]!.html).toContain('<html lang="de">');
  });

  it('reads stored preferences leniently, English otherwise', () => {
    expect([mailLocale('de'), mailLocale('de-AT'), mailLocale('DE'), mailLocale('en'), mailLocale('fr'), mailLocale(null), mailLocale(3)]).toEqual(['de', 'de', 'de', 'en', 'en', 'en', 'en']);
  });
});

describe('contract and withdrawal mails', () => {
  it('welcome to Pro confirms the contract: seller, plan and price, renewal, terms and the withdrawal right', () => {
    const r = renderTemplate('pro-welcome', SAMPLE['pro-welcome']);
    expect(r.subject).toBe('Welcome to IAUTI Platform Pro');
    expect(r.text).toContain('Seller: IG Next e.U., Vorgartenstraße 120B/18, 1020 Wien, Austria, hello@iautilabs.com.');
    expect(r.text).toContain('Plan: IAUTI Platform Pro, monthly, €19.00 a month, VAT included. Started 20 December 2026.');
    expect(r.text).toContain('It renews every month until you cancel.');
    expect(r.text).toContain('Terms: https://platform.iautilabs.com/terms');
    expect(r.text).toContain('withdraw within 14 days, until 3 January 2027, 10:00 CET');
    expect(r.text).toContain('Withdraw from contract here');
    expect(r.html).toContain('href="https://platform.iautilabs.com/p/suitcase/billing"');
    const yearly = renderTemplate('pro-welcome', { ...SAMPLE['pro-welcome'], interval: 'year', amount: 19000 });
    expect(yearly.text).toContain('Pro, yearly, €190.00 a year');
    expect(yearly.text).toContain('renews every year');
    expect(renderTemplate('pro-welcome', { ...SAMPLE['pro-welcome'], amount: null, withdrawalDeadline: null }).text).toContain('Plan: IAUTI Platform Pro, monthly. Started');
  });

  it('the withdrawal confirmation says what, when, how much and that the account is on Free', () => {
    const r = renderTemplate('withdrawal-confirmation', SAMPLE['withdrawal-confirmation']);
    expect(r.subject).toBe('We received your withdrawal');
    expect(r.text).toContain('Hello Ana Popescu');
    expect(r.text).toContain('Contract: IAUTI Platform Pro, monthly, started 20 December 2026.');
    expect(r.text).toContain('Withdrawal received: 23 December 2026, 10:00 CET.');
    expect(r.text).toContain('Refund: €16.55, to the payment method you used, within 14 days.');
    expect(r.text).toContain('your account moved to Free');
    expect(renderTemplate('withdrawal-confirmation', { ...SAMPLE['withdrawal-confirmation'], refundAmount: 0 }).text).toContain('nothing to refund');
    expect(renderTemplate('withdrawal-confirmation', { ...SAMPLE['withdrawal-confirmation'], name: '<i>x</i>' }).html).toContain('&lt;i&gt;x&lt;/i&gt;');
  });

  it('the seller copy names the customer, the account and the Stripe refund', () => {
    const r = renderTemplate('withdrawal-received', SAMPLE['withdrawal-received']);
    expect(r.subject).toBe('Withdrawal received: IAUTI Platform Pro, yearly');
    expect(r.text).toContain('sent to ana@example.com');
    expect(r.text).toContain('Name: Ana Popescu. Account: acct-1.');
    expect(r.text).toContain('Refund: €188.44');
    expect(r.text).toContain('Stripe refund: re_1.');
  });

  it('formats money and Vienna times', () => {
    expect(formatMoney(1900, 'eur')).toBe('€19.00');
    expect(formatMoney(1234, 'usd')).toBe('US$12.34');
    expect(formatDateTime('2026-07-01T12:00:00Z')).toBe('1 July 2026, 14:00 CEST');
    expect(formatDate(null)).toBe('unknown date');
    expect(formatMoney(1900, 'eur', 'de')).toBe('19,00\u00a0€');
    expect(formatDateTime('2026-07-01T12:00:00Z', 'de')).toBe('1. Juli 2026, 14:00 MESZ');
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
