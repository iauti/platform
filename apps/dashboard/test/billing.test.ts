import { entitlements } from '@iauti/platform-billing';
import { describe, expect, it } from 'vitest';
import { appLimitMessage, billingStatus, callBilling, installWarning, needsAttention, shortDate, usageFrom, usageRows, type AccountRow } from '../src/lib/billing';

const free = entitlements('free');
const pro = entitlements('pro');
const account = (over: Partial<AccountRow> = {}): AccountRow => ({
  id: 'a1', owner_id: 'u1', plan: 'pro', subscription_status: 'active', current_period_end: '2027-01-22T00:00:00Z', cancel_at_period_end: false, has_billing: true, price_lookup_key: 'pro_monthly_eur', subscription_started_at: '2026-12-22T00:00:00Z', ...over,
});

describe('billing view', () => {
  it('usage rows against Free', () => {
    const rows = usageRows(free, usageFrom({ apps: 1, active_installs: 950, extra_members: 1 }));
    expect(rows.map((r) => [r.id, r.used, r.limit, r.included, r.level])).toEqual([
      ['apps', 1, 1, true, 'near'],
      ['installs', 950, 1000, true, 'near'],
      ['screenshots', 0, null, false, 'ok'],
      ['history', 0, 30, true, 'ok'],
      ['team', 1, null, false, 'over'],
      ['push', 0, null, false, 'ok'],
    ]);
  });
  it('usage rows against Pro', () => {
    const rows = usageRows(pro, usageFrom({ apps: 4, active_installs: 100 }));
    expect(rows[0]).toMatchObject({ id: 'apps', used: 4, limit: null, level: 'ok', share: null });
    expect(rows[2]).toMatchObject({ id: 'screenshots', included: true });
    expect(rows.at(-1)).toMatchObject({ id: 'push', included: true });
  });
  it('the install warning is soft and only near or over the limit', () => {
    expect(installWarning(free, 100)).toBeNull();
    expect(installWarning(free, 850)).toMatchObject({ tone: 'warn' });
    expect(installWarning(free, 1500)?.text).toMatch(/Nothing stops/);
    expect(installWarning(pro, 1500)).toBeNull();
  });
  it('status lines', () => {
    const end = '2027-01-22T00:00:00Z';
    expect(billingStatus(null)).toMatchObject({ key: 'free' });
    expect(billingStatus(account())).toEqual({ key: 'renews', plan: 'Pro', paid: 'Pro', end });
    expect(billingStatus(account({ cancel_at_period_end: true }))).toMatchObject({ key: 'cancelling', plan: 'Pro', end });
    expect(billingStatus(account({ subscription_status: 'past_due' }))).toMatchObject({ key: 'pastDue', plan: 'Pro', end: null });
    expect(billingStatus(account({ plan: 'free', subscription_status: 'canceled', current_period_end: null }))).toMatchObject({ key: 'free' });
    expect(billingStatus(account({ plan: 'free', subscription_status: 'unpaid' }))).toMatchObject({ key: 'unpaid', plan: 'Free', paid: 'Pro' });
    expect(billingStatus(account({ plan: 'free', subscription_status: 'incomplete' }))).toMatchObject({ key: 'incomplete' });
    expect(billingStatus(account({ plan: 'free', subscription_status: 'paused' }))).toMatchObject({ key: 'paused' });
    expect(billingStatus(account({ subscription_status: 'trialing' }))).toMatchObject({ key: 'trial', end });
  });
  it('dates in the reader’s language', () => {
    expect(shortDate('2027-01-22T00:00:00Z')).toBe('22 Jan 2027');
    expect(shortDate('2027-01-22T00:00:00Z', 'de')).toBe('22. Jan. 2027');
  });
  it('a subscription that needs attention goes to the portal, not checkout', () => {
    for (const s of ['past_due', 'unpaid', 'incomplete', 'paused']) expect(needsAttention(account({ subscription_status: s }))).toBe(true);
    for (const s of ['active', 'trialing', 'canceled', 'incomplete_expired', null]) expect(needsAttention(account({ subscription_status: s }))).toBe(false);
    expect(needsAttention(null)).toBe(false);
  });
  it('maps the database’s app limit error', () => {
    expect(appLimitMessage({ code: 'PT402', message: 'x' })).toMatch(/Upgrade on the Billing page/);
    expect(appLimitMessage({ code: 'PT402', message: 'app_limit: the Indie plan includes 3 app(s)' })).toBe('The Indie plan includes 3 apps. Upgrade to Pro to add more.');
    expect(appLimitMessage({ code: '23505' })).toBeNull();
    expect(appLimitMessage(null)).toBeNull();
  });
});

describe('callBilling', () => {
  const opts = (fetch: typeof globalThis.fetch) => ({ supabaseUrl: 'https://x.supabase.co/', anonKey: 'sb_publishable_x', accessToken: 'jwt', fetch });
  it('posts to the edge function as the user and returns the Stripe url', async () => {
    const calls: [string, RequestInit][] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/c/1' }));
    }) as unknown as typeof globalThis.fetch;
    expect(await callBilling('checkout', { interval: 'year', returnPath: '/p/a/billing' }, opts(fetch))).toEqual({ ok: true, url: 'https://checkout.stripe.com/c/1' });
    expect(calls[0]![0]).toBe('https://x.supabase.co/functions/v1/billing/checkout');
    expect((calls[0]![1].headers as Record<string, string>).authorization).toBe('Bearer jwt');
    expect(JSON.parse(String(calls[0]![1].body))).toEqual({ interval: 'year', returnPath: '/p/a/billing' });
  });
  it('turns errors into codes the page words', async () => {
    const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof globalThis.fetch;
    expect(await callBilling('portal', {}, opts(answer(409, { error: 'no subscription yet: upgrade first' })))).toEqual({ ok: false, error: 'noSubscription' });
    expect(await callBilling('checkout', {}, opts(answer(400, { error: 'price_not_found' })))).toEqual({ ok: false, error: 'priceNotFound' });
    expect(await callBilling('checkout', {}, opts(answer(500, { error: 'boom' })))).toEqual({ ok: false, error: 'unavailable' });
    expect(await callBilling('checkout', {}, opts(answer(200, { url: 'javascript:alert(1)' })))).toMatchObject({ ok: false });
    const offline = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof globalThis.fetch;
    expect(await callBilling('checkout', {}, opts(offline))).toEqual({ ok: false, error: 'unreachable' });
  });
});

describe('install cap banner', () => {
  const now = new Date('2027-01-20T00:00:00Z');
  it('over the limit on Pro: the grace ends on a date, then screenshots and push pause', () => {
    const w = installWarning(pro, 26_000, { counted: 26_000, overSince: '2027-01-17T06:50:00Z', capped: false }, now);
    expect(w).toMatchObject({ tone: 'danger', contact: false });
    expect(w?.text).toMatch(/pause on 24 Jan 2027/);
    expect(w?.text).toMatch(/Upgrade to resume/);
  });
  it('capped on Pro: says what is paused and the plan to move to', () => {
    const capped = entitlements('pro', { installsCapped: true });
    expect(installWarning(capped, 31_000, { counted: 31_000, overSince: null, capped: true }, now)?.text).toMatch(/paused.*Upgrade to Studio/);
  });
  it('over or capped on Studio: a quote by mail', () => {
    const studio = entitlements('studio', { installsCapped: true });
    const w = installWarning(studio, 130_000, { counted: 130_000, overSince: null, capped: true }, now);
    expect(w).toMatchObject({ contact: true });
    expect(w?.text).toMatch(/Contact us for more than 100,000 installs/);
  });
});
