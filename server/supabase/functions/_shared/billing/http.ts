// Generated from packages/billing/src/http.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The billing HTTP surface as a plain `(Request) => Response` function, so the edge function is
 * a few lines of wiring and the routes are tested in Node with fakes.
 *
 *   POST /checkout   { interval: 'month' | 'year', returnPath? }   signed-in user → { url }
 *                    (a subscription that needs attention → { url: <portal>, portal: true })
 *   POST /portal     { returnPath? }                                signed-in user → { url }
 *   POST /webhook    Stripe event, `Stripe-Signature` verified      → 200 { received, status }
 *
 * Checkout and portal act on the caller's own account (the one that owns their apps). Webhook
 * answers 400 to a bad signature and 500 when applying failed, so Stripe retries; 200 for
 * duplicates and events we do not handle. An event for an account we do not know is logged
 * (store.recordUnknown) and answered 503 while a retry can still find the account (a young event
 * racing the checkout that links it, see retryUnknownAccount), 200 otherwise.
 */
import { needsAttention } from './account.ts';
import { PLANS, resolveLookupKey, type BillingInterval, type LookupKeyOverrides } from './plans.ts';
import type { PaymentProvider } from './provider.ts';
import { ProviderError } from './provider.ts';
import { SignatureError } from './signature.ts';
import type { BillingStore } from './store.ts';
import { applyStripeEvent, type BillingOutcome } from './webhook.ts';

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
    const price = PLANS.pro.prices.find((p) => p.interval === interval)!;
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
    if (account.plan === 'pro' && account.stripeSubscriptionId) return json(409, { error: 'already on Pro: manage the subscription in the portal' });
    const session = await deps.provider.createCheckout({
      accountId: account.id,
      customerId: account.stripeCustomerId,
      email: caller.email,
      lookupKey: resolveLookupKey(price.lookupKey, deps.lookupKeyOverrides),
      termsUrl: new URL('/terms', deps.dashboardUrl).toString(),
      successUrl: withQuery(deps.dashboardUrl, path, 'checkout=success'),
      cancelUrl: withQuery(deps.dashboardUrl, path, 'checkout=cancelled'),
    });
    log.info('billing.checkout', { interval });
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
