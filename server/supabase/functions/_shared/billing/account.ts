// Generated from packages/billing/src/account.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * A billing account: who pays for a set of projects. One per owner (the user who created the
 * apps); see the migration for the table. Plan state changes only through applyEvent.
 */
import type { PlanId } from './plans.ts';

/** Stripe subscription statuses (https://docs.stripe.com/api/subscriptions/object#subscription_object-status). */
export type SubscriptionStatus =
  | 'incomplete'
  | 'incomplete_expired'
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'unpaid'
  | 'paused';

export const SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  'incomplete',
  'incomplete_expired',
  'trialing',
  'active',
  'past_due',
  'canceled',
  'unpaid',
  'paused',
];

export interface BillingAccount {
  id: string;
  ownerId: string;
  plan: PlanId;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  subscriptionStatus: SubscriptionStatus | null;
  priceLookupKey: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** `created` of the newest Stripe event applied, so an older event delivered late changes nothing. */
  stripeEventAt: string | null;
  /** When the current subscription started (Stripe's `start_date`): the 14-day withdrawal window. */
  subscriptionStartedAt: string | null;
}

export type AccountPatch = Partial<Omit<BillingAccount, 'id' | 'ownerId'>>;

/**
 * Statuses that keep the paid plan. `past_due` keeps it while Stripe retries the card (the owner
 * gets a payment-failed mail); `unpaid`, `canceled`, `incomplete*` and `paused` fall back to Free.
 */
export const PAID_STATUSES: readonly SubscriptionStatus[] = ['active', 'trialing', 'past_due'];

export function planForSubscription(status: SubscriptionStatus | null, plan: PlanId): PlanId {
  return status && PAID_STATUSES.includes(status) ? plan : 'free';
}

/**
 * Statuses of a subscription that still exists and wants something from the customer: a failed
 * or missing payment (`past_due`, `unpaid`, `incomplete`) or a pause. A second Checkout would start
 * a second subscription next to it (and charge twice once the first recovers), so the owner goes
 * to the customer portal to settle this one instead. `incomplete_expired` and `canceled` are over.
 */
export const ATTENTION_STATUSES: readonly SubscriptionStatus[] = ['past_due', 'unpaid', 'incomplete', 'paused'];

export const needsAttention = (a: Pick<BillingAccount, 'stripeSubscriptionId' | 'subscriptionStatus'>): boolean =>
  Boolean(a.stripeSubscriptionId) && a.subscriptionStatus !== null && ATTENTION_STATUSES.includes(a.subscriptionStatus);

export const isSubscriptionStatus = (v: unknown): v is SubscriptionStatus =>
  typeof v === 'string' && (SUBSCRIPTION_STATUSES as readonly string[]).includes(v);
