// Generated from packages/notifications/src/events.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Domain events: what happened, with ids only. No report text, replies or emails travel in an
 * event, so logging one (its type) is always safe.
 */

export type DomainEvent =
  | { type: 'feedback.received'; projectId: string; reportId: string; kind: string }
  | { type: 'thread.replied'; projectId: string; reportId: string; /** The reply's id: one mail per reply (dedupe). */ messageId?: string }
  | { type: 'billing.plan_changed'; accountId: string; fromPlan: string; toPlan: string }
  | {
      /** A new paid contract (the welcome mail confirms it); amounts in minor units. */
      type: 'billing.pro_started';
      accountId: string;
      subscriptionId: string;
      planName: string;
      interval: 'month' | 'year' | null;
      amount: number | null;
      currency: string | null;
      startedAt: string | null;
    }
  | { type: 'billing.payment_failed'; accountId: string }
  | { type: 'usage.near_limit'; accountId: string; used: number; limit: number; level: 'near' | 'over'; planName: string; pauses?: boolean };

export type EventType = DomainEvent['type'];

/** What a mail is about. Members switch feedback and replies; owners also usage. Billing always goes. */
export type Topic = 'feedback' | 'replies' | 'billing' | 'usage';

export const TOPIC_OF: Record<EventType, Topic> = {
  'feedback.received': 'feedback',
  'thread.replied': 'replies',
  'billing.plan_changed': 'billing',
  'billing.pro_started': 'billing',
  'billing.payment_failed': 'billing',
  'usage.near_limit': 'usage',
};

export interface Preferences {
  /** A new feedback report arrived. */
  feedback: boolean;
  /** An app user replied in a feedback thread. */
  replies: boolean;
  /** The account's apps neared or reached the plan's monthly install limit (owners only). */
  usage: boolean;
}

/** New members, and members without a saved row, get everything. */
export const DEFAULT_PREFERENCES: Preferences = { feedback: true, replies: true, usage: true };

export const PREFERENCE_TOPICS = Object.keys(DEFAULT_PREFERENCES) as (keyof Preferences)[];

/** Plain-language labels for the settings page. */
export const PREFERENCE_LABELS: Record<keyof Preferences, { label: string; hint: string }> = {
  feedback: { label: 'New feedback', hint: 'A bug report, idea, question or praise arrives from the app.' },
  replies: { label: 'Replies from users', hint: 'Someone answers in a feedback thread.' },
  usage: { label: 'Install limit warnings', hint: 'Your apps reach 80% or 100% of the plan\'s monthly active installs. At most one mail per step a month.' },
};

/** Topics only the account owner gets (the settings page shows them to owners only). */
export const OWNER_TOPICS: readonly (keyof Preferences)[] = ['usage'];

export function preferencesOf(saved: Partial<Record<keyof Preferences, unknown>> | null | undefined): Preferences {
  const out = { ...DEFAULT_PREFERENCES };
  for (const k of PREFERENCE_TOPICS) if (typeof saved?.[k] === 'boolean') out[k] = saved[k] as boolean;
  return out;
}

/**
 * The events a billing webhook outcome means (structural, so this package does not depend on
 * billing): a new contract, a plan change, a failed payment, or none.
 *
 * Turning Pro on is confirmed by the welcome mail (`billing.pro_started`, once per subscription,
 * sent when the subscription event with the price arrives), not by "your plan changed": a
 * checkout.session.completed that turns Pro on first is followed by that event.
 */
export function billingEvents(
  outcome: {
    status: string;
    type?: string;
    accountId?: string;
    planBefore?: string;
    planAfter?: string;
    paymentFailed?: boolean;
    stale?: boolean;
    contract?: { subscriptionId: string; plan: string; interval: 'month' | 'year' | null; amount: number | null; currency: string | null; startedAt: string | null };
  },
  planName: (id: string) => string,
): DomainEvent[] {
  if (outcome.status !== 'applied' || !outcome.accountId || outcome.stale) return [];
  const out: DomainEvent[] = [];
  const c = outcome.contract;
  if (c) {
    out.push({
      type: 'billing.pro_started',
      accountId: outcome.accountId,
      subscriptionId: c.subscriptionId,
      planName: planName(c.plan),
      interval: c.interval,
      amount: c.amount,
      currency: c.currency,
      startedAt: c.startedAt,
    });
  }
  const toPaid = outcome.planAfter !== undefined && outcome.planAfter !== 'free';
  const welcomed = toPaid && (Boolean(c) || outcome.type === 'checkout.session.completed');
  if (outcome.planBefore && outcome.planAfter && outcome.planBefore !== outcome.planAfter && !welcomed) {
    out.push({ type: 'billing.plan_changed', accountId: outcome.accountId, fromPlan: planName(outcome.planBefore), toPlan: planName(outcome.planAfter) });
  }
  if (outcome.paymentFailed) out.push({ type: 'billing.payment_failed', accountId: outcome.accountId });
  return out;
}
