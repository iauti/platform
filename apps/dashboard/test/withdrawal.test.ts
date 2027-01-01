import { describe, expect, it } from 'vitest';
import { callWithdraw, contractOf, money, withdrawalState, type WithdrawalAccount, type WithdrawalRow } from '../src/lib/withdrawal';

const DAY = 86_400_000;
const START = '2026-12-20T09:00:00.000Z';
const t0 = Date.parse(START);
const pro = (over: Partial<WithdrawalAccount> = {}): WithdrawalAccount => ({ plan: 'pro', subscription_status: 'active', price_lookup_key: 'pro_monthly_eur', subscription_started_at: START, ...over });
const state = (over: Partial<Parameters<typeof withdrawalState>[0]> = {}) => withdrawalState({ account: pro(), isOwner: true, withdrawal: null, now: t0 + 3 * DAY, ...over });

describe('the withdrawal button', () => {
  it('shows to the owner within 14 days of the subscription start, with the deadline and the contract', () => {
    expect(state()).toEqual({ kind: 'offer', deadline: '2027-01-03T09:00:00.000Z', contract: { plan: 'Pro', interval: 'month', since: START } });
    expect(state({ now: t0 })).toMatchObject({ kind: 'offer' });
    expect(state({ now: t0 + 14 * DAY })).toMatchObject({ kind: 'offer' });
  });

  it('shows nothing after 14 days', () => {
    expect(state({ now: t0 + 14 * DAY + 1000 })).toBeNull();
    expect(state({ now: t0 + 40 * DAY })).toBeNull();
  });

  it('shows nothing to members, on Free, or without a subscription start', () => {
    expect(state({ isOwner: false })).toBeNull();
    expect(state({ account: null })).toBeNull();
    expect(state({ account: pro({ plan: 'free', subscription_status: null, subscription_started_at: null }) })).toBeNull();
    expect(state({ account: pro({ subscription_started_at: null }) })).toBeNull();
    expect(state({ account: pro({ subscription_status: 'canceled' }) })).toBeNull();
  });

  it('after a withdrawal: when it was received and the refund, instead of the button', () => {
    const w: WithdrawalRow = { received_at: '2026-12-23T09:30:00.000Z', email: 'ana@example.com', refund_amount: 1655, currency: 'eur', status: 'completed' };
    expect(state({ withdrawal: w })).toEqual({ kind: 'received', at: w.received_at, email: 'ana@example.com', refund: { minor: 1655, currency: 'eur' } });
    // The webhook moved the account to Free since: still shown for the 14 refund days.
    expect(state({ withdrawal: w, account: pro({ plan: 'free', subscription_status: 'canceled', subscription_started_at: null }), now: t0 + 10 * DAY })).toMatchObject({ kind: 'received' });
    expect(state({ withdrawal: { ...w, refund_amount: 0 } })).toMatchObject({ refund: null });
    expect(state({ withdrawal: w, now: Date.parse(w.received_at) + 15 * DAY, account: pro({ plan: 'free', subscription_started_at: null }) })).toBeNull();
    // A withdrawal of an earlier subscription does not hide the button of a new one.
    expect(state({ withdrawal: { ...w, received_at: '2026-11-01T00:00:00Z' } })).toMatchObject({ kind: 'offer' });
    expect(state({ withdrawal: w, isOwner: false })).toBeNull();
  });

  it('names the contract', () => {
    expect(contractOf(pro({ price_lookup_key: 'pro_yearly_eur' }))).toEqual({ plan: 'Pro', interval: 'year', since: START });
    expect(contractOf(pro({ price_lookup_key: null, subscription_started_at: null }))).toEqual({ plan: 'Pro', interval: null, since: null });
  });

  it('refunds as currency in the reader’s language', () => {
    expect(money(1655, 'eur')).toBe('€16.55');
    expect(money(1655, 'eur', 'de')).toMatch(/^16,55\s€$/);
  });
});

describe('callWithdraw', () => {
  const env = { supabaseUrl: 'https://x.supabase.co/', anonKey: 'anon', accessToken: 'jwt' };
  it('posts the name and email with the user token', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ withdrawal: { status: 'completed' } }), { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    expect(await callWithdraw({ name: 'Ana', email: 'ana@example.com' }, { ...env, fetch })).toEqual({ ok: true });
    expect(calls[0]!.url).toBe('https://x.supabase.co/functions/v1/billing/withdraw');
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe('Bearer jwt');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ name: 'Ana', email: 'ana@example.com' });
  });

  it('turns error codes into codes the page words', async () => {
    const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof globalThis.fetch;
    expect(await callWithdraw({ name: 'A', email: 'a@b.co' }, { ...env, fetch: answer(409, { error: 'withdrawal_period_over' }) })).toEqual({ ok: false, error: 'periodOver' });
    expect(await callWithdraw({ name: '', email: 'a@b.co' }, { ...env, fetch: answer(400, { error: 'name_required' }) })).toEqual({ ok: false, error: 'nameRequired' });
    expect(await callWithdraw({ name: 'A', email: 'a@b.co' }, { ...env, fetch: answer(500, {}) })).toEqual({ ok: false, error: 'failed' });
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof globalThis.fetch;
    expect(await callWithdraw({ name: 'A', email: 'a@b.co' }, { ...env, fetch: down })).toEqual({ ok: false, error: 'failed' });
  });
});
