// Generated from packages/billing/src/withdrawal.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The EU right of withdrawal (Directive (EU) 2023/2673, §13a FAGG): a consumer may withdraw from
 * the Pro subscription within 14 days of subscribing. Pure: the window, the pro-rata refund and
 * the shape of a recorded withdrawal. The billing handler (POST /withdraw) and the dashboard's
 * button both decide with these functions.
 *
 * Refund (terms §4a): what was paid, minus the share for the days Pro was on before the
 * withdrawal was received: amount × (1 − days used / days in the period), days used rounded up
 * to whole days, rounded to the nearest cent.
 */

export const WITHDRAWAL_DAYS = 14;
const DAY_MS = 86_400_000;

const ms = (t: string | number | Date): number => (t instanceof Date ? t.getTime() : typeof t === 'number' ? t : Date.parse(t));

/** The last moment a withdrawal is accepted: 14 days after the subscription started. */
export function withdrawalDeadline(startedAt: string | number | Date): Date {
  return new Date(ms(startedAt) + WITHDRAWAL_DAYS * DAY_MS);
}

/** Whether a withdrawal received at `at` is in time for a subscription that started at `startedAt`. */
export function withdrawalOpen(startedAt: string | number | Date | null | undefined, at: string | number | Date): boolean {
  if (startedAt === null || startedAt === undefined) return false;
  const start = ms(startedAt);
  const now = ms(at);
  if (!Number.isFinite(start) || !Number.isFinite(now)) return false;
  return now >= start && now - start <= WITHDRAWAL_DAYS * DAY_MS;
}

export interface RefundInput {
  /** What the customer paid for the period, in the currency's minor unit (cents). */
  amount: number;
  periodStart: string | number | Date;
  periodEnd: string | number | Date;
  receivedAt: string | number | Date;
}

export interface Refund {
  /** Minor units (cents). */
  amount: number;
  daysUsed: number;
  daysInPeriod: number;
}

/** The pro-rata refund of a period for a withdrawal received at `receivedAt`. */
export function withdrawalRefund({ amount, periodStart, periodEnd, receivedAt }: RefundInput): Refund {
  const paid = Math.max(0, Math.round(amount));
  const start = ms(periodStart);
  const daysInPeriod = Math.max(0, Math.round((ms(periodEnd) - start) / DAY_MS));
  if (!paid || daysInPeriod < 1) return { amount: paid, daysUsed: 0, daysInPeriod };
  const daysUsed = Math.min(daysInPeriod, Math.max(0, Math.ceil((ms(receivedAt) - start) / DAY_MS)));
  return { amount: Math.round((paid * (daysInPeriod - daysUsed)) / daysInPeriod), daysUsed, daysInPeriod };
}

export type WithdrawalStatus = 'pending' | 'completed';

/** A withdrawal as recorded in ops.withdrawals. `receivedAt` is when the first request arrived. */
export interface WithdrawalRecord {
  id: string;
  accountId: string;
  subscriptionId: string;
  receivedAt: string;
  /** The name and confirmation address the person entered. Never logged. */
  name: string;
  email: string;
  /** What was withdrawn: plan id, interval and the subscription's start. */
  plan: string;
  interval: 'month' | 'year' | null;
  subscriptionStartedAt: string | null;
  status: WithdrawalStatus;
  /** Minor units; null until completed. */
  refundAmount: number | null;
  currency: string | null;
  /** Stripe's refund id; null when nothing was paid (nothing to refund). */
  refundId: string | null;
}

export interface WithdrawalClaim {
  accountId: string;
  subscriptionId: string;
  name: string;
  email: string;
  plan: string;
  interval: 'month' | 'year' | null;
  subscriptionStartedAt: string | null;
  receivedAt: string;
}

export interface WithdrawalResult {
  refundAmount: number;
  currency: string | null;
  refundId: string | null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The name and email from the withdrawal form, trimmed; a code for what is missing. */
export function withdrawalInput(body: { name?: unknown; email?: unknown }, fallbackEmail: string | null): { name: string; email: string } | { error: 'name_required' | 'email_invalid' } {
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 200) return { error: 'name_required' };
  const given = typeof body.email === 'string' ? body.email.trim() : '';
  const email = given || fallbackEmail || '';
  if (!EMAIL.test(email) || email.length > 320) return { error: 'email_invalid' };
  return { name, email };
}
