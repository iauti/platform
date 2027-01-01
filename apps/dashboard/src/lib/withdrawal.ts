/**
 * The EU withdrawal function on the billing page (§13a FAGG): when the button shows, what the
 * confirm step needs, and the call to the billing edge function. The words are in the Billing
 * messages (withdraw.*). The 14-day window is decided by
 * @iauti/platform-billing (the same function POST /withdraw checks with).
 */
import { PLANS, priceFor, withdrawalDeadline, withdrawalOpen, type PlanId } from '@iauti/platform-billing';
import type { AccountRow } from './billing';

/** Why the withdrawal did not go through: the page words it (Billing.withdraw.errors.<code>). */
export const WITHDRAW_ERRORS = ['signIn', 'nameRequired', 'emailInvalid', 'noSubscription', 'periodOver', 'notConfigured', 'failed'] as const;
export type WithdrawError = (typeof WITHDRAW_ERRORS)[number];
export const isWithdrawError = (v: unknown): v is WithdrawError => typeof v === 'string' && (WITHDRAW_ERRORS as readonly string[]).includes(v);

/** The billing function's error codes. */
const ERRORS: Record<string, WithdrawError> = {
  'sign in first': 'signIn',
  name_required: 'nameRequired',
  email_invalid: 'emailInvalid',
  no_subscription: 'noSubscription',
  withdrawal_period_over: 'periodOver',
  not_configured: 'notConfigured',
};

export const withdrawalError = (code: string): WithdrawError => ERRORS[code] ?? 'failed';

/** A row of ops.withdrawals as the owner reads it. */
export interface WithdrawalRow {
  received_at: string;
  email: string;
  refund_amount: number | null;
  currency: string | null;
  status: string;
}

export type WithdrawalAccount = Pick<AccountRow, 'plan' | 'subscription_status' | 'price_lookup_key' | 'subscription_started_at'>;

/** The contract the withdrawal is about: "IAUTI Platform Pro, monthly, since 20 Dec 2026" once worded. */
export interface Contract {
  plan: string;
  interval: 'month' | 'year' | null;
  /** When the subscription started (ISO). */
  since: string | null;
}

export function contractOf(a: WithdrawalAccount): Contract {
  return {
    plan: PLANS[a.plan as PlanId]?.name ?? 'Pro',
    interval: priceFor(a.price_lookup_key)?.price.interval ?? null,
    since: a.subscription_started_at,
  };
}

/** An amount in minor units as currency in the reader's language: "€16.55", "16,55 €". */
export const money = (minor: number, currency: string | null, locale = 'en') =>
  new Intl.NumberFormat(locale === 'en' ? 'en-IE' : locale, { style: 'currency', currency: (currency || 'eur').toUpperCase() }).format(minor / 100);

/** A withdrawal of the current subscription (received after it started). */
const withdrawnNow = (a: WithdrawalAccount, w: WithdrawalRow | null | undefined) =>
  Boolean(w && (!a.subscription_started_at || Date.parse(w.received_at) >= Date.parse(a.subscription_started_at)));

/** A refund in minor units; null when nothing was paid. */
export type Refund = { minor: number; currency: string | null } | null;

/**
 * What the billing page shows about withdrawing (times are ISO; the page formats them):
 *   offer    the owner, on a paid plan, less than 14 days since the subscription started: the button
 *   received a withdrawal of the last 14 days: when it was received and the refund
 *   null     anything else (members, Free, after 14 days): nothing
 */
export function withdrawalState(
  { account, isOwner, withdrawal, now = Date.now() }: { account: WithdrawalAccount | null; isOwner: boolean; withdrawal?: WithdrawalRow | null; now?: number },
): { kind: 'offer'; deadline: string; contract: Contract } | { kind: 'received'; at: string; email: string; refund: Refund } | null {
  if (!account || !isOwner) return null;
  if (withdrawal && withdrawnNow(account, withdrawal)) {
    if (now - Date.parse(withdrawal.received_at) > 14 * 86_400_000) return null;
    const refund = withdrawal.refund_amount ? { minor: withdrawal.refund_amount, currency: withdrawal.currency } : null;
    return { kind: 'received', at: withdrawal.received_at, email: withdrawal.email, refund };
  }
  const ended = account.subscription_status === 'canceled' || account.subscription_status === 'incomplete_expired';
  if (account.plan === 'free' || ended || !withdrawalOpen(account.subscription_started_at, now)) return null;
  return { kind: 'offer', deadline: withdrawalDeadline(account.subscription_started_at!).toISOString(), contract: contractOf(account) };
}

export type WithdrawCall = { ok: true } | { ok: false; error: WithdrawError };

/** POST /billing/withdraw as the signed-in user. */
export async function callWithdraw(
  body: { name: string; email: string },
  { supabaseUrl, anonKey, accessToken, fetch: doFetch = fetch }: { supabaseUrl: string; anonKey: string; accessToken: string; fetch?: typeof fetch },
): Promise<WithdrawCall> {
  let res: Response;
  try {
    res = await doFetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/billing/withdraw`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, apikey: anonKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    return { ok: false, error: withdrawalError('') };
  }
  const json = (await res.json().catch(() => ({}))) as { withdrawal?: unknown; error?: unknown };
  if (res.ok && json.withdrawal) return { ok: true };
  return { ok: false, error: withdrawalError(typeof json.error === 'string' ? json.error : '') };
}
