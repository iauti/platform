// Generated from packages/billing/src/webhook.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Stripe events → plan state, idempotently. Pure apart from the store it is given.
 *
 *   checkout.session.completed      links the Stripe customer and subscription to the account
 *                                   (client_reference_id) and turns the paid plan on
 *   customer.subscription.created   plan, status, price, period end, cancel-at-period-end (or a
 *   customer.subscription.updated   `cancel_at` date) from the subscription; status decides the
 *                                   plan (planForSubscription)
 *   customer.subscription.deleted   back to Free
 *   invoice.payment_failed          marks the subscription past_due and reports it (a mail goes out)
 *
 * Idempotency: an event id that was applied is skipped (`duplicate`). Ordering: subscription
 * events older than the newest applied one (`stripeEventAt`) change nothing, so a late delivery
 * never rolls the plan back. An event for an account we cannot find is not marked processed, so
 * Stripe's retry (or a manual resend) can apply it later; `retry` says whether asking Stripe to
 * retry can help (retryUnknownAccount).
 */
import { PAID_STATUSES, isSubscriptionStatus, planForSubscription, type AccountPatch, type BillingAccount } from './account.ts';
import { catalogueKeyFor, isPaidPlanId, priceFor, type LookupKeyOverrides, type PlanId } from './plans.ts';
import type { ProviderEvent } from './provider.ts';
import type { AccountRef, BillingStore } from './store.ts';

export const HANDLED_EVENTS = [
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.payment_failed',
] as const;

export type BillingOutcome =
  | { status: 'duplicate' | 'ignored'; eventId: string; type: string }
  | { status: 'unknown_account'; eventId: string; type: string; retry: boolean }
  | {
      status: 'applied';
      eventId: string;
      type: string;
      accountId: string;
      planBefore: PlanId;
      planAfter: PlanId;
      paymentFailed: boolean;
      /** The event was older than state already applied: recorded, nothing changed. */
      stale: boolean;
      /**
       * A new Pro contract: the first subscription event that puts this subscription on Pro with
       * its price known. The welcome mail (the contract confirmation) is sent once for it.
       */
      contract?: ContractStarted;
    };

export interface ContractStarted {
  subscriptionId: string;
  plan: PlanId;
  interval: 'month' | 'year' | null;
  /** Minor units, VAT included; null when the price has no amount. */
  amount: number | null;
  currency: string | null;
  /** ISO time the subscription started. */
  startedAt: string | null;
}

type Obj = Record<string, unknown>;
/** A paid plan id from metadata, else `fallback`. */
const paidPlanOr = (v: unknown, fallback: PlanId): PlanId => (isPaidPlanId(v) ? v : fallback);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
/** Stripe fields that may be an id or an expanded object. */
const idOf = (v: unknown): string | null => str(v) ?? (v && typeof v === 'object' ? str((v as Obj).id) : null);
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const iso = (unixSeconds: unknown): string | null =>
  typeof unixSeconds === 'number' && unixSeconds > 0 ? new Date(unixSeconds * 1000).toISOString() : null;

/**
 * The subscription item that sells the plan. A Studio subscription may carry a second item
 * (extra installs, STUDIO_EXTRA_INSTALLS) in any order, so the item whose price is a plan in the
 * catalogue wins; otherwise the first.
 */
function planItem(sub: Obj, overrides: LookupKeyOverrides = {}): Obj {
  const items = obj(sub.items).data;
  if (!Array.isArray(items)) return {};
  return obj(items.find((i) => priceFor(catalogueKeyFor(str(obj(obj(i).price).lookup_key), overrides))) ?? items[0]);
}

/** What a subscription object says about the account. */
export function subscriptionPatch(sub: Obj, overrides: LookupKeyOverrides = {}): AccountPatch {
  const item = planItem(sub, overrides);
  const lookupKey = str(obj(item.price).lookup_key);
  const catalogue = catalogueKeyFor(lookupKey, overrides);
  // A price outside the catalogue: the plan Checkout recorded on the subscription, else Pro.
  const paidPlan: PlanId = priceFor(catalogue)?.plan.id ?? paidPlanOr(obj(sub.metadata).plan, 'pro');
  const status = isSubscriptionStatus(sub.status) ? sub.status : null;
  // Newer API versions moved the period to the subscription item.
  const periodEnd = iso(sub.current_period_end) ?? iso(item.current_period_end);
  // Newer API versions (2025-03-31 on) cancel from the customer portal by setting `cancel_at`
  // (the period end) and leave `cancel_at_period_end` false. Either way the plan ends then.
  const cancelAt = status === 'canceled' ? null : iso(sub.cancel_at);
  return {
    plan: planForSubscription(status, paidPlan),
    stripeSubscriptionId: str(sub.id),
    stripeCustomerId: idOf(sub.customer),
    subscriptionStatus: status,
    priceLookupKey: catalogue,
    // A cancellation set for before the period ends is when access ends.
    currentPeriodEnd: cancelAt && (!periodEnd || cancelAt < periodEnd) ? cancelAt : periodEnd,
    cancelAtPeriodEnd: sub.cancel_at_period_end === true || cancelAt !== null,
    subscriptionStartedAt: iso(sub.start_date),
  };
}

function refFor(type: string, o: Obj): AccountRef {
  const meta = obj(o.metadata);
  if (type === 'checkout.session.completed') {
    return { accountId: str(o.client_reference_id) ?? str(meta.account_id), subscriptionId: idOf(o.subscription), customerId: idOf(o.customer) };
  }
  if (type.startsWith('customer.subscription.')) {
    return { accountId: str(meta.account_id), subscriptionId: str(o.id), customerId: idOf(o.customer) };
  }
  // invoice.*: the subscription moved under parent.subscription_details in newer API versions.
  const sub = idOf(o.subscription) ?? idOf(obj(obj(o.parent).subscription_details).subscription);
  return { accountId: str(obj(obj(obj(o.parent).subscription_details).metadata).account_id), subscriptionId: sub, customerId: idOf(o.customer) };
}

/**
 * How long after an event's `created` an unknown account is answered with a retryable error.
 * Stripe retries a failed delivery within minutes at first, then hours apart for three days, and
 * disables an endpoint that keeps failing; an hour covers the races below and then stops failing.
 */
export const UNKNOWN_ACCOUNT_RETRY_SECONDS = 3600;

/**
 * Whether a retry can help an event whose account we cannot find. Accounts are created before
 * Checkout opens (the checkout route calls accountForUser), so a missing account is either a race
 * or for good:
 *   - race: a subscription or invoice event names only the customer or subscription, and arrives
 *     before checkout.session.completed has linked those ids to the account. The next delivery
 *     finds it. Same for a checkout naming our account id while that row is not visible yet.
 *   - for good: the account was deleted (its owner deleted their user), or the event belongs to
 *     another deployment sharing the Stripe account, or names nothing we could ever match.
 * So: retry while the event is young and names something we could match; otherwise answer 200
 * (logged in ops.billing_events), because a 5xx forever only gets the endpoint disabled.
 */
export function retryUnknownAccount(ref: AccountRef, eventCreated: number, nowMs: number): boolean {
  const named = Boolean(ref.accountId || ref.customerId || ref.subscriptionId);
  const age = nowMs / 1000 - eventCreated;
  return named && eventCreated > 0 && age < UNKNOWN_ACCOUNT_RETRY_SECONDS;
}

const isPaying = (status: unknown) => typeof status === 'string' && (PAID_STATUSES as readonly string[]).includes(status);
const otherSubscription = (account: BillingAccount, sub: Obj) =>
  Boolean(account.stripeSubscriptionId) && account.stripeSubscriptionId !== str(sub.id);

/**
 * `created` has one-second resolution and Stripe often sends `subscription.created` (incomplete)
 * and `subscription.updated` (active) in the same second, in either order. A `created` event is
 * never newer than state already applied for the same subscription, so a tie counts as stale
 * for it; otherwise a late `created` would put a paying account back on Free.
 */
const isStale = (account: BillingAccount, event: ProviderEvent) => {
  if (!account.stripeEventAt) return false;
  const applied = new Date(account.stripeEventAt).getTime();
  const at = event.created * 1000;
  const sameSubscription = account.stripeSubscriptionId === str(obj(event.data.object).id);
  return event.type === 'customer.subscription.created' && sameSubscription ? applied >= at : applied > at;
};

export async function applyStripeEvent(
  event: ProviderEvent,
  store: BillingStore,
  { lookupKeyOverrides = {}, now = Date.now }: { lookupKeyOverrides?: LookupKeyOverrides; now?: () => number } = {},
): Promise<BillingOutcome> {
  const base = { eventId: event.id, type: event.type };
  if (!(HANDLED_EVENTS as readonly string[]).includes(event.type)) return { status: 'ignored', ...base };
  if (await store.hasProcessed(event.id)) return { status: 'duplicate', ...base };

  const o = obj(event.data.object);
  const ref = refFor(event.type, o);
  const account = await store.findAccount(ref);
  if (!account) return { status: 'unknown_account', ...base, retry: retryUnknownAccount(ref, event.created, now()) };

  let patch: AccountPatch = {};
  let paymentFailed = false;
  let stale = false;
  let contract: ContractStarted | undefined;
  const eventAt = iso(event.created);

  switch (event.type) {
    case 'checkout.session.completed': {
      patch = { stripeCustomerId: idOf(o.customer) ?? account.stripeCustomerId, stripeSubscriptionId: idOf(o.subscription) ?? account.stripeSubscriptionId };
      // The subscription events carry the real status; until one says otherwise, a completed
      // subscription checkout means the plan it sold is on (also when coming back after a cancellation).
      if (!isPaying(account.subscriptionStatus) && o.mode === 'subscription' && o.status === 'complete') {
        patch = { ...patch, plan: paidPlanOr(obj(o.metadata).plan, 'pro'), subscriptionStatus: 'active' };
      }
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      // A second subscription that is not paying (an old one ending) never replaces a paying one.
      if (otherSubscription(account, o) && isPaying(account.subscriptionStatus) && !isPaying(o.status)) {
        stale = true;
        break;
      }
      if (isStale(account, event)) {
        stale = true;
        break;
      }
      patch = { ...subscriptionPatch(o, lookupKeyOverrides), stripeEventAt: eventAt };
      // New to a paid plan, or paid before the price was known (checkout.session.completed came
      // first), or another subscription: a new contract. Moving between paid plans on the same
      // subscription is not a new contract (the plan-changed mail tells the owner).
      if (patch.plan !== 'free' && patch.stripeSubscriptionId && (account.plan === 'free' || !account.priceLookupKey || account.stripeSubscriptionId !== patch.stripeSubscriptionId)) {
        const price = obj(planItem(o, lookupKeyOverrides).price);
        const interval = obj(price.recurring).interval;
        contract = {
          subscriptionId: patch.stripeSubscriptionId,
          plan: patch.plan ?? 'pro',
          interval: interval === 'month' || interval === 'year' ? interval : (priceFor(patch.priceLookupKey)?.price.interval ?? null),
          amount: typeof price.unit_amount === 'number' ? price.unit_amount : null,
          currency: str(price.currency),
          startedAt: patch.subscriptionStartedAt ?? null,
        };
      }
      break;
    }
    case 'customer.subscription.deleted': {
      if (isStale(account, event) || otherSubscription(account, o)) {
        stale = true;
        break;
      }
      patch = {
        plan: 'free',
        subscriptionStatus: 'canceled',
        stripeSubscriptionId: null,
        priceLookupKey: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        subscriptionStartedAt: null,
        stripeEventAt: eventAt,
      };
      break;
    }
    case 'invoice.payment_failed': {
      paymentFailed = true;
      if (account.subscriptionStatus === 'active' || account.subscriptionStatus === 'trialing') patch = { subscriptionStatus: 'past_due' };
      break;
    }
  }

  if (Object.keys(patch).length) await store.updateAccount(account.id, patch);
  await store.markProcessed(event.id, event.type);
  return {
    status: 'applied',
    ...base,
    accountId: account.id,
    planBefore: account.plan,
    planAfter: patch.plan ?? account.plan,
    paymentFailed,
    stale,
    ...(contract ? { contract } : {}),
  };
}
