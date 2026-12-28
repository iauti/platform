/**
 * The EU withdrawal function on the billing page (§13a FAGG): when the button shows, what the
 * confirm step says, and the call to the billing edge function. The 14-day window is decided by
 * @iauti/platform-billing (the same function POST /withdraw checks with).
 */
import { PLANS, priceFor, withdrawalDeadline, withdrawalOpen, type PlanId } from '@iauti/platform-billing';
import type { AccountRow } from './billing';
import { dateTime } from './format';

/** Every string the withdrawal shows. Plain, short, no reasons asked. */
export const WITHDRAWAL_COPY = {
  button: 'Withdraw from contract here',
  offer: (deadline: string) => `You subscribed less than 14 days ago. Consumers can withdraw until ${deadline}, without giving a reason.`,
  title: 'Withdraw from contract',
  description: 'Check the details and confirm. No reason needed.',
  nameLabel: 'Your name',
  contractLabel: 'Contract',
  emailLabel: 'Email for the confirmation',
  emailHint: 'We send the confirmation of your withdrawal here.',
  effect: 'Your paid plan ends now and your account moves to Free. We refund what you paid, minus the share for the days the plan was on, to the payment method you used, within 14 days.',
  confirm: 'Confirm withdrawal',
  back: 'Back to billing',
  received: (at: string, email: string) => `We received your withdrawal on ${at}. The confirmation went to ${email}.`,
  refund: (amount: string) => `Refund: ${amount}, to the payment method you used, within 14 days. Your account moves to Free.`,
  noRefund: 'Nothing was paid, so there is nothing to refund. Your account moves to Free.',
} as const;

const ERRORS: Record<string, string> = {
  'sign in first': 'Sign in again.',
  name_required: 'Enter your name.',
  email_invalid: 'Enter a valid email for the confirmation.',
  no_subscription: 'There is no subscription to withdraw from.',
  withdrawal_period_over: 'The 14 days to withdraw are over. You can still cancel in Manage billing.',
  not_configured: 'Billing is not set up yet. Try again later.',
};

export const withdrawalError = (code: string) => ERRORS[code] ?? 'The withdrawal did not go through. Try again, or write to hello@iautilabs.com.';

/** A row of ops.withdrawals as the owner reads it. */
export interface WithdrawalRow {
  received_at: string;
  email: string;
  refund_amount: number | null;
  currency: string | null;
  status: string;
}

export type WithdrawalAccount = Pick<AccountRow, 'plan' | 'subscription_status' | 'price_lookup_key' | 'subscription_started_at'>;

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "IAUTI Platform Pro, monthly, since 20 Dec 2026". */
export function contractLabel(a: WithdrawalAccount): string {
  const plan = PLANS[a.plan as PlanId]?.name ?? 'Pro';
  const interval = priceFor(a.price_lookup_key)?.price.interval;
  const parts = [`IAUTI Platform ${plan}`];
  if (interval) parts.push(interval === 'year' ? 'yearly' : 'monthly');
  if (a.subscription_started_at) parts.push(`since ${shortDate(a.subscription_started_at)}`);
  return parts.join(', ');
}

export const money = (minor: number, currency: string | null) =>
  new Intl.NumberFormat('en-IE', { style: 'currency', currency: (currency || 'eur').toUpperCase() }).format(minor / 100);

/** A withdrawal of the current subscription (received after it started). */
const withdrawnNow = (a: WithdrawalAccount, w: WithdrawalRow | null | undefined) =>
  Boolean(w && (!a.subscription_started_at || Date.parse(w.received_at) >= Date.parse(a.subscription_started_at)));

/**
 * What the billing page shows about withdrawing:
 *   offer    the owner, on a paid plan, less than 14 days since the subscription started: the button
 *   received a withdrawal of the last 14 days: when it was received and the refund
 *   null     anything else (members, Free, after 14 days): nothing
 */
export function withdrawalState(
  { account, isOwner, withdrawal, now = Date.now() }: { account: WithdrawalAccount | null; isOwner: boolean; withdrawal?: WithdrawalRow | null; now?: number },
): { kind: 'offer'; deadline: string; contract: string } | { kind: 'received'; text: string; refund: string } | null {
  if (!account || !isOwner) return null;
  if (withdrawal && withdrawnNow(account, withdrawal)) {
    if (now - Date.parse(withdrawal.received_at) > 14 * 86_400_000) return null;
    const refund = withdrawal.refund_amount ? WITHDRAWAL_COPY.refund(money(withdrawal.refund_amount, withdrawal.currency)) : WITHDRAWAL_COPY.noRefund;
    return { kind: 'received', text: WITHDRAWAL_COPY.received(dateTime(withdrawal.received_at), withdrawal.email), refund };
  }
  const ended = account.subscription_status === 'canceled' || account.subscription_status === 'incomplete_expired';
  if (account.plan === 'free' || ended || !withdrawalOpen(account.subscription_started_at, now)) return null;
  return { kind: 'offer', deadline: dateTime(withdrawalDeadline(account.subscription_started_at!).toISOString()), contract: contractLabel(account) };
}

export type WithdrawCall = { ok: true } | { ok: false; error: string };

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
