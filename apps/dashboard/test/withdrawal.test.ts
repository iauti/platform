import { describe, expect, it } from 'vitest';
import { WITHDRAWAL_COPY, callWithdraw, contractLabel, withdrawalState, type WithdrawalAccount, type WithdrawalRow } from '../src/lib/withdrawal';

const DAY = 86_400_000;
const START = '2026-12-20T09:00:00.000Z';
const t0 = Date.parse(START);
const pro = (over: Partial<WithdrawalAccount> = {}): WithdrawalAccount => ({ plan: 'pro', subscription_status: 'active', price_lookup_key: 'pro_monthly_eur', subscription_started_at: START, ...over });
const state = (over: Partial<Parameters<typeof withdrawalState>[0]> = {}) => withdrawalState({ account: pro(), isOwner: true, withdrawal: null, now: t0 + 3 * DAY, ...over });

describe('the withdrawal button', () => {
  it('shows to the owner within 14 days of the subscription start, with the deadline and the contract', () => {
    expect(state()).toEqual({ kind: 'offer', deadline: '03 Jan 2027, 09:00 UTC', contract: 'IAUTI Platform Pro, monthly, since 20 Dec 2026' });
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
    expect(state({ withdrawal: w })).toEqual({
      kind: 'received',
      text: 'We received your withdrawal on 23 Dec 2026, 09:30 UTC. The confirmation went to ana@example.com.',
      refund: 'Refund: €16.55, to the payment method you used, within 14 days. Your account moves to Free.',
    });
    // The webhook moved the account to Free since: still shown for the 14 refund days.
    expect(state({ withdrawal: w, account: pro({ plan: 'free', subscription_status: 'canceled', subscription_started_at: null }), now: t0 + 10 * DAY })).toMatchObject({ kind: 'received' });
    expect(state({ withdrawal: { ...w, refund_amount: 0 } })).toMatchObject({ refund: WITHDRAWAL_COPY.noRefund });
    expect(state({ withdrawal: w, now: Date.parse(w.received_at) + 15 * DAY, account: pro({ plan: 'free', subscription_started_at: null }) })).toBeNull();
    // A withdrawal of an earlier subscription does not hide the button of a new one.
    expect(state({ withdrawal: { ...w, received_at: '2026-11-01T00:00:00Z' } })).toMatchObject({ kind: 'offer' });
    expect(state({ withdrawal: w, isOwner: false })).toBeNull();
  });

  it('names the contract', () => {
    expect(contractLabel(pro({ price_lookup_key: 'pro_yearly_eur' }))).toBe('IAUTI Platform Pro, yearly, since 20 Dec 2026');
    expect(contractLabel(pro({ price_lookup_key: null, subscription_started_at: null }))).toBe('IAUTI Platform Pro');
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

  it('turns error codes into plain messages', async () => {
    const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof globalThis.fetch;
    expect(await callWithdraw({ name: 'A', email: 'a@b.co' }, { ...env, fetch: answer(409, { error: 'withdrawal_period_over' }) })).toEqual({ ok: false, error: 'The 14 days to withdraw are over. You can still cancel in Manage billing.' });
    expect(await callWithdraw({ name: '', email: 'a@b.co' }, { ...env, fetch: answer(400, { error: 'name_required' }) })).toEqual({ ok: false, error: 'Enter your name.' });
    expect((await callWithdraw({ name: 'A', email: 'a@b.co' }, { ...env, fetch: answer(500, {}) })).ok).toBe(false);
    const down = (async () => {
      throw new Error('offline');
    }) as unknown as typeof globalThis.fetch;
    expect(await callWithdraw({ name: 'A', email: 'a@b.co' }, { ...env, fetch: down })).toMatchObject({ ok: false });
  });
});
