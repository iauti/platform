// Generated from packages/billing/src/http.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The billing HTTP surface as a plain `(Request) => Response` function, so the edge function is
 * a few lines of wiring and the routes are tested in Node with fakes.
 *
 *   POST /checkout   { interval: 'month' | 'year', returnPath? }   signed-in user → { url }
 *                    (a subscription that needs attention → { url: <portal>, portal: true })
 *   POST /portal     { returnPath? }                                signed-in user → { url }
 *   POST /withdraw   { name, email? }                               signed-in owner → { withdrawal }
 *                    (EU right of withdrawal: cancels at once, refunds pro rata, see ./withdrawal)
 *   POST /webhook    Stripe event, `Stripe-Signature` verified      → 200 { received, status }
 *
 * Checkout and portal act on the caller's own account (the one that owns their apps). Webhook
 * answers 400 to a bad signature and 500 when applying failed, so Stripe retries; 200 for
 * duplicates and events we do not handle. An event for an account we do not know is logged
 * (store.recordUnknown) and answered 503 while a retry can still find the account (a young event
 * racing the checkout that links it, see retryUnknownAccount), 200 otherwise.
 */
import { needsAttention } from './account.ts';
import { PLANS, catalogueKeyFor, isPaidPlanId, priceFor, resolveLookupKey, type BillingInterval, type LookupKeyOverrides, type PlanId } from './plans.ts';
import type { PaymentProvider } from './provider.ts';
import { ProviderError } from './provider.ts';
import { SignatureError } from './signature.ts';
import type { BillingStore } from './store.ts';
import { applyStripeEvent, type BillingOutcome } from './webhook.ts';
import { withdrawalInput, withdrawalOpen, withdrawalRefund, WITHDRAWAL_DAYS, type WithdrawalRecord } from './withdrawal.ts';

export interface Caller {
  userId: string;
  email: string | null;
}

export interface BillingLog {
  info(event: string, fields?: Record<string, string | number | boolean | null>): void;
  error(event: string, fields?: Record<string, string | number | boolean | null>): void;
}

export interface BillingHandlerDeps {
  provider: PaymentProvider;
  store: BillingStore;
  /** The signed-in user from the request's Authorization header, or null. */
  authenticate(req: Request): Promise<Caller | null>;
  /** Where Checkout and the portal send people back to, e.g. https://platform.iautilabs.com. */
  dashboardUrl: string;
  lookupKeyOverrides?: LookupKeyOverrides;
  /** The clock (tests). */
  now?: () => number;
  /** After an event was applied: emit notifications. Must not throw; it is not awaited for the response. */
  onOutcome?(outcome: BillingOutcome): Promise<void> | void;
  /**
   * After a withdrawal completed: send the confirmation (durable medium) and the seller's copy.
   * Awaited before the answer, so the mail leaves without delay; errors are logged, not returned.
   * It is called again for a repeated request, so it must be idempotent (the mail ledger).
   */
  onWithdrawal?(withdrawal: WithdrawalRecord): Promise<void> | void;
  /** Keeps background work alive after the response (EdgeRuntime.waitUntil). */
  waitUntil?(promise: Promise<unknown>): void;
  log?: BillingLog;
  /** Only the part after the function's name is routed: /functions/v1/billing/checkout → /checkout. */
  basePath?: RegExp;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const silent: BillingLog = { info() {}, error() {} };

/** A path inside the dashboard: starts with one slash, no scheme or host. */
export function safeReturnPath(value: unknown, fallback = '/'): string {
  return typeof value === 'string' && /^\/(?![/\\])[\w\-./?=&%]*$/.test(value) && value.length <= 300 ? value : fallback;
}

function withQuery(base: string, path: string, query: string) {
  const url = new URL(path, base);
  for (const [k, v] of new URLSearchParams(query)) url.searchParams.set(k, v);
  return url.toString();
}

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function createBillingHandler(deps: BillingHandlerDeps): (req: Request) => Promise<Response> {
  const log = deps.log ?? silent;
  const base = deps.basePath ?? /^.*?\/billing(?=\/|$)/;

  async function checkout(req: Request) {
    const caller = await deps.authenticate(req);
    if (!caller) return json(401, { error: 'sign in first' });
    const b = await body(req);
    const interval: BillingInterval = b.interval === 'year' ? 'year' : 'month';
    // Pro when the request names no plan (older dashboards); Free is never bought.
    const plan: PlanId = b.plan === undefined ? 'pro' : isPaidPlanId(b.plan) ? b.plan : 'free';
    if (plan === 'free') return json(400, { error: 'unknown_plan' });
    const price = PLANS[plan].prices.find((p) => p.interval === interval)!;
    const account = await deps.store.accountForUser(caller.userId);
    const path = safeReturnPath(b.returnPath, '/');
    // An unpaid, past-due, incomplete or paused subscription is settled in the portal, never by a
    // second Checkout next to it (see ATTENTION_STATUSES).
    if (needsAttention(account)) {
      if (!account.stripeCustomerId) return json(409, { error: 'subscription_needs_attention' });
      const session = await deps.provider.createPortal({ customerId: account.stripeCustomerId, returnUrl: new URL(path, deps.dashboardUrl).toString() });
      log.info('billing.checkout.portal', { status: account.subscriptionStatus });
      return json(200, { url: session.url, portal: true });
    }
    // A paying account moves between paid plans in the portal (Stripe prorates), never through a
    // second subscription next to the first.
    if (account.plan !== 'free' && account.stripeSubscriptionId) {
      if (account.plan === plan) return json(409, { error: 'already_on_plan' });
      if (!account.stripeCustomerId) return json(409, { error: 'subscription_needs_attention' });
      const session = await deps.provider.createPortal({
        customerId: account.stripeCustomerId,
        returnUrl: new URL(path, deps.dashboardUrl).toString(),
        updateSubscriptionId: account.stripeSubscriptionId,
      });
      log.info('billing.checkout.change_plan', { from: account.plan, to: plan });
      return json(200, { url: session.url, portal: true });
    }
    const session = await deps.provider.createCheckout({
      accountId: account.id,
      customerId: account.stripeCustomerId,
      email: caller.email,
      lookupKey: resolveLookupKey(price.lookupKey, deps.lookupKeyOverrides),
      plan,
      planName: PLANS[plan].name,
      termsUrl: new URL('/terms', deps.dashboardUrl).toString(),
      successUrl: withQuery(deps.dashboardUrl, path, 'checkout=success'),
      cancelUrl: withQuery(deps.dashboardUrl, path, 'checkout=cancelled'),
    });
    log.info('billing.checkout', { plan, interval });
    return json(200, session);
  }

  async function portal(req: Request) {
    const caller = await deps.authenticate(req);
    if (!caller) return json(401, { error: 'sign in first' });
    const b = await body(req);
    const account = await deps.store.accountForUser(caller.userId);
    if (!account.stripeCustomerId) return json(409, { error: 'no subscription yet: upgrade first' });
    const session = await deps.provider.createPortal({
      customerId: account.stripeCustomerId,
      returnUrl: new URL(safeReturnPath(b.returnPath, '/'), deps.dashboardUrl).toString(),
    });
    log.info('billing.portal');
    return json(200, session);
  }

  const DAY_MS = 86_400_000;
  const nowMs = () => (deps.now ?? Date.now)();
  /** What the owner sees of a withdrawal (their own name and email included). */
  const view = (w: WithdrawalRecord) => ({
    status: w.status,
    receivedAt: w.receivedAt,
    plan: w.plan,
    interval: w.interval,
    subscriptionStartedAt: w.subscriptionStartedAt,
    name: w.name,
    email: w.email,
    refundAmount: w.refundAmount,
    currency: w.currency,
  });

  async function confirm(w: WithdrawalRecord) {
    if (!deps.onWithdrawal) return;
    try {
      await deps.onWithdrawal(w);
    } catch (err) {
      log.error('billing.withdraw.mail', { error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
    }
  }

  /**
   * The EU withdrawal. Idempotent: the record is claimed first (once per subscription, with the
   * time the first request arrived), Stripe calls carry idempotency keys, and a completed record
   * is answered as it is. A request that failed half-way is finished by the next one.
   */
  async function withdraw(req: Request) {
    const caller = await deps.authenticate(req);
    if (!caller) return json(401, { error: 'sign in first' });
    const account = await deps.store.accountForUser(caller.userId);
    const existing = await deps.store.latestWithdrawal(account.id);
    const recent = existing && nowMs() - Date.parse(existing.receivedAt) <= WITHDRAWAL_DAYS * DAY_MS;
    // Done already (the webhook may have cleared the subscription since): the first result.
    if (existing?.status === 'completed' && (existing.subscriptionId === account.stripeSubscriptionId || (!account.stripeSubscriptionId && recent))) {
      await confirm(existing);
      log.info('billing.withdraw', { repeated: true });
      return json(200, { withdrawal: view(existing), repeated: true });
    }
    const pending = existing?.status === 'pending' && (existing.subscriptionId === account.stripeSubscriptionId || !account.stripeSubscriptionId) ? existing : null;
    const subscriptionId = account.stripeSubscriptionId ?? pending?.subscriptionId ?? null;
    if (!subscriptionId) return json(409, { error: 'no_subscription' });

    const input = pending ? { name: pending.name, email: pending.email } : withdrawalInput(await body(req), caller.email);
    if ('error' in input) return json(400, { error: input.error });

    const sub = await deps.provider.getSubscription(subscriptionId);
    if (!sub) return json(409, { error: 'no_subscription' });
    const receivedAt = pending?.receivedAt ?? new Date(nowMs()).toISOString();
    if (!pending) {
      if (sub.status === 'canceled' || sub.status === 'incomplete_expired') return json(409, { error: 'no_subscription' });
      if (!withdrawalOpen(sub.startDate * 1000, receivedAt)) return json(409, { error: 'withdrawal_period_over' });
    }
    const catalogue = priceFor(catalogueKeyFor(sub.lookupKey, deps.lookupKeyOverrides));
    let record = await deps.store.claimWithdrawal({
      accountId: account.id,
      subscriptionId: sub.id,
      name: input.name,
      email: input.email,
      plan: catalogue?.plan.id ?? account.plan,
      interval: sub.interval ?? catalogue?.price.interval ?? null,
      subscriptionStartedAt: new Date(sub.startDate * 1000).toISOString(),
      receivedAt,
    });
    if (record.status === 'completed') {
      await confirm(record);
      return json(200, { withdrawal: view(record), repeated: true });
    }

    // (a) End the subscription now. No proration invoice: the refund below settles the period.
    if (sub.status !== 'canceled') await deps.provider.cancelSubscription(sub.id, { idempotencyKey: `withdrawal-cancel-${sub.id}` });

    // (b) Refund the latest paid invoice pro rata, for the days before the withdrawal was received.
    const invoice = sub.latestInvoice?.paid ? sub.latestInvoice : null;
    const refund =
      invoice && sub.periodStart && sub.periodEnd
        ? withdrawalRefund({ amount: invoice.amountPaid, periodStart: sub.periodStart * 1000, periodEnd: sub.periodEnd * 1000, receivedAt: record.receivedAt })
        : { amount: 0, daysUsed: 0, daysInPeriod: 0 };
    let refundId: string | null = null;
    if (invoice && refund.amount > 0) {
      refundId = (
        await deps.provider.createRefund({
          paymentIntentId: invoice.paymentIntentId,
          chargeId: invoice.chargeId,
          amount: refund.amount,
          metadata: { account_id: account.id, reason: 'withdrawal' },
          idempotencyKey: `withdrawal-refund-${sub.id}`,
        })
      ).id;
    }

    // (c) The record; (d, e) the confirmation and the seller's copy.
    record = await deps.store.completeWithdrawal(record.id, { refundAmount: refund.amount, currency: invoice?.currency ?? null, refundId });
    await confirm(record);
    log.info('billing.withdraw', { interval: record.interval, refunded: refund.amount > 0, daysUsed: refund.daysUsed });
    return json(200, { withdrawal: view(record), repeated: false });
  }

  async function webhook(req: Request) {
    const raw = await req.text();
    let event;
    try {
      event = await deps.provider.verifyWebhook(raw, req.headers.get('stripe-signature'));
    } catch (err) {
      if (err instanceof SignatureError) {
        log.error('billing.webhook.signature', { reason: err.message });
        return json(400, { error: 'invalid signature' });
      }
      throw err;
    }
    const outcome = await applyStripeEvent(event, deps.store, { lookupKeyOverrides: deps.lookupKeyOverrides, now: deps.now });
    log.info('billing.webhook', { type: outcome.type, status: outcome.status });
    if (outcome.status === 'unknown_account') {
      // Logging must not decide the answer: a failed log write still answers as below.
      await deps.store.recordUnknown(outcome.eventId, outcome.type).catch((err) => log.error('billing.webhook.log', { error: (err as { code?: string }).code ?? 'error' }));
      if (outcome.retry) return json(503, { error: 'unknown_account', retry: true });
      return json(200, { received: true, status: outcome.status });
    }
    if (outcome.status === 'applied' && deps.onOutcome) {
      const work = Promise.resolve()
        .then(() => deps.onOutcome!(outcome))
        .catch((err) => log.error('billing.notify', { error: (err as Error)?.name ?? 'error' }));
      if (deps.waitUntil) deps.waitUntil(work);
      else await work;
    }
    return json(200, { received: true, status: outcome.status });
  }

  return async (req: Request) => {
    const path = new URL(req.url).pathname.replace(base, '') || '/';
    try {
      if (req.method !== 'POST') return json(405, { error: 'POST only' });
      if (path === '/checkout') return await checkout(req);
      if (path === '/portal') return await portal(req);
      if (path === '/withdraw') return await withdraw(req);
      if (path === '/webhook') return await webhook(req);
      return json(404, { error: 'no such route' });
    } catch (err) {
      if (err instanceof ProviderError) {
        log.error('billing.provider', { code: err.code, status: err.status });
        return json(err.status >= 500 ? 502 : 400, { error: err.code });
      }
      log.error('billing.error', { error: (err as { code?: string }).code ?? (err as Error)?.name ?? 'error' });
      return json(500, { error: 'internal error' });
    }
  };
}
