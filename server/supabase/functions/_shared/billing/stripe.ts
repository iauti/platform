// Generated from packages/billing/src/stripe.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Stripe adapter over plain fetch (runs in Deno edge functions and Node). Form-encoded requests
 * to the REST API, as Stripe's own SDKs send them. Never logs keys or customer data.
 */
import type { CheckoutRequest, PaidInvoice, PaymentProvider, PortalRequest, ProviderEvent, RefundRequest, SubscriptionDetails } from './provider.ts';
import { ProviderError } from './provider.ts';
import { SignatureError, verifyStripeSignature } from './signature.ts';

export interface StripeConfig {
  /** STRIPE_SECRET_KEY (sk_live_… / sk_test_… or a restricted rk_ key). */
  secretKey: string;
  /** STRIPE_WEBHOOK_SECRET (whsec_…) of the webhook endpoint. */
  webhookSecret: string;
  fetch?: typeof fetch;
  apiBase?: string;
  /** Pins the API version of requests (events follow the endpoint's version). */
  apiVersion?: string;
  /**
   * The customer portal configuration (`bpc_…`) for portal sessions. Optional: without it Stripe
   * uses the account's default configuration. Set it when the Stripe account serves other products
   * too and this product's portal settings are a separate, non-default configuration.
   */
  portalConfiguration?: string;
}

type Params = Record<string, string | number | boolean | null | undefined>;
type Obj = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
/** Stripe fields that may be an id or an expanded object. */
const idOf = (v: unknown): string | null => str(v) ?? str(obj(v).id);

/** Stripe's form encoding; nested keys are spelled out by the caller (`line_items[0][price]`). */
export function formEncode(params: Params): string {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) body.append(k, String(v));
  return body.toString();
}

export function stripeProvider(config: StripeConfig): PaymentProvider {
  const doFetch = config.fetch ?? fetch;
  const base = (config.apiBase ?? 'https://api.stripe.com').replace(/\/$/, '');

  async function call<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params: Params = {}, idempotencyKey?: string): Promise<T> {
    if (!config.secretKey) throw new ProviderError(500, 'not_configured', 'STRIPE_SECRET_KEY is not set');
    const encoded = formEncode(params);
    // GET and DELETE carry their parameters in the query, as Stripe's SDKs send them.
    const url = method !== 'POST' && encoded ? `${base}${path}?${encoded}` : `${base}${path}`;
    const headers: Record<string, string> = { authorization: `Bearer ${config.secretKey}` };
    if (config.apiVersion) headers['stripe-version'] = config.apiVersion;
    if (method === 'POST') headers['content-type'] = 'application/x-www-form-urlencoded';
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
    const res = await doFetch(url, { method, headers, body: method === 'POST' ? encoded : undefined });
    const json = (await res.json().catch(() => ({}))) as { error?: { code?: string; type?: string; message?: string } } & T;
    if (!res.ok) {
      const e = json.error ?? {};
      throw new ProviderError(res.status, e.code ?? e.type ?? 'stripe_error', `Stripe ${path}: ${e.message ?? res.status}`);
    }
    return json;
  }

  async function priceId(lookupKey: string): Promise<string> {
    const list = await call<{ data: { id: string; currency: string; recurring?: unknown }[] }>('GET', '/v1/prices', {
      'lookup_keys[0]': lookupKey,
      active: true,
      limit: 1,
    });
    const price = list.data?.[0];
    if (!price) throw new ProviderError(400, 'price_not_found', `No active Stripe price with lookup key ${lookupKey}`);
    return price.id;
  }

  /**
   * The payment behind an invoice. API versions before 2025-03-31 put `payment_intent` (and
   * `charge`) on the invoice; newer ones list it under /v1/invoice_payments.
   */
  async function invoiceDetails(raw: Obj): Promise<PaidInvoice | null> {
    const id = str(raw.id);
    if (!id) return null;
    const invoice: PaidInvoice = {
      id,
      paid: raw.status === 'paid',
      amountPaid: typeof raw.amount_paid === 'number' ? raw.amount_paid : 0,
      currency: str(raw.currency) ?? 'eur',
      paymentIntentId: idOf(raw.payment_intent),
      chargeId: idOf(raw.charge),
    };
    if (invoice.paid && invoice.amountPaid > 0 && !invoice.paymentIntentId && !invoice.chargeId) {
      const list = await call<{ data?: Obj[] }>('GET', '/v1/invoice_payments', { invoice: id, status: 'paid', limit: 1 });
      const payment = obj(list.data?.[0]?.payment);
      invoice.paymentIntentId = idOf(payment.payment_intent);
      invoice.chargeId = idOf(payment.charge);
    }
    return invoice;
  }

  return {
    async getSubscription(subscriptionId: string): Promise<SubscriptionDetails | null> {
      let sub: Obj;
      try {
        sub = await call<Obj>('GET', `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, { 'expand[0]': 'latest_invoice' });
      } catch (err) {
        if (err instanceof ProviderError && err.status === 404) return null;
        throw err;
      }
      const items = obj(sub.items).data;
      const item = obj(Array.isArray(items) ? items[0] : null);
      const price = obj(item.price);
      const interval = obj(price.recurring).interval;
      const latest = sub.latest_invoice;
      // Newer API versions moved the period to the subscription item.
      const num = (v: unknown) => (typeof v === 'number' ? v : null);
      return {
        id: str(sub.id) ?? subscriptionId,
        status: str(sub.status),
        startDate: num(sub.start_date) ?? num(sub.created) ?? 0,
        periodStart: num(sub.current_period_start) ?? num(item.current_period_start),
        periodEnd: num(sub.current_period_end) ?? num(item.current_period_end),
        lookupKey: str(price.lookup_key),
        interval: interval === 'month' || interval === 'year' ? interval : null,
        latestInvoice: latest && typeof latest === 'object' ? await invoiceDetails(latest as Obj) : null,
      };
    },

    async cancelSubscription(subscriptionId: string, { idempotencyKey }: { idempotencyKey: string }) {
      await call('DELETE', `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, { prorate: false, invoice_now: false }, idempotencyKey);
    },

    async createRefund(r: RefundRequest) {
      const target = r.paymentIntentId ? { payment_intent: r.paymentIntentId } : r.chargeId ? { charge: r.chargeId } : null;
      if (!target) throw new ProviderError(409, 'no_payment', 'The invoice has no payment to refund');
      // Stripe keeps idempotency keys for 24 hours; a refund made earlier for this withdrawal is
      // found by its metadata instead, so a late retry never refunds twice.
      const existing = await call<{ data?: Obj[] }>('GET', '/v1/refunds', { ...target, limit: 100 });
      const found = existing.data?.find((x) => obj(x.metadata).reason === r.metadata.reason && x.status !== 'failed' && x.status !== 'canceled');
      if (found && str(found.id)) return { id: str(found.id)! };
      const params: Params = { ...target, amount: r.amount, reason: 'requested_by_customer' };
      for (const [k, v] of Object.entries(r.metadata)) params[`metadata[${k}]`] = v;
      const refund = await call<{ id?: string }>('POST', '/v1/refunds', params, r.idempotencyKey);
      if (!refund.id) throw new ProviderError(502, 'no_refund', 'Stripe returned a refund without an id');
      return { id: refund.id };
    },

    async createCheckout(r: CheckoutRequest) {
      const price = await priceId(r.lookupKey);
      const session = await call<{ url?: string }>('POST', '/v1/checkout/sessions', {
        mode: 'subscription',
        'line_items[0][price]': price,
        'line_items[0][quantity]': 1,
        client_reference_id: r.accountId,
        'metadata[account_id]': r.accountId,
        'metadata[plan]': r.plan,
        'subscription_data[metadata][account_id]': r.accountId,
        customer: r.customerId ?? undefined,
        customer_email: r.customerId ? undefined : (r.email ?? undefined),
        // Stripe refuses tax_id_collection with an existing customer unless Checkout may save
        // the name (and the collected address) back to it: a returning customer would get a 400.
        'customer_update[name]': r.customerId ? 'auto' : undefined,
        'customer_update[address]': r.customerId ? 'auto' : undefined,
        allow_promotion_codes: true,
        billing_address_collection: 'auto',
        'tax_id_collection[enabled]': true,
        // Stripe Tax (registered in Austria and the EU OSS scheme): Austrian VAT at home, the
        // customer's country VAT for consumers elsewhere in the EU, reverse charge for EU businesses
        // with a valid VAT ID. Prices are VAT-inclusive, so the total stays the same.
        'automatic_tax[enabled]': true,
        // Consumers: asking for the plan to start now (14-day withdrawal right, see /terms §4).
        'custom_text[submit][message]': r.termsUrl
          ? `By subscribing you accept the [terms](${r.termsUrl}) and ask for ${r.planName} to start now. Consumers can still withdraw within 14 days and pay only for the days used.`
          : undefined,
        success_url: r.successUrl,
        cancel_url: r.cancelUrl,
      });
      if (!session.url) throw new ProviderError(502, 'no_url', 'Stripe returned a Checkout Session without a url');
      return { url: session.url };
    },

    async createPortal(r: PortalRequest) {
      const session = await call<{ url?: string }>('POST', '/v1/billing_portal/sessions', {
        customer: r.customerId,
        return_url: r.returnUrl,
        configuration: config.portalConfiguration || undefined,
        'flow_data[type]': r.updateSubscriptionId ? 'subscription_update' : undefined,
        'flow_data[subscription_update][subscription]': r.updateSubscriptionId || undefined,
      });
      if (!session.url) throw new ProviderError(502, 'no_url', 'Stripe returned a portal session without a url');
      return { url: session.url };
    },

    async verifyWebhook(rawBody: string, header: string | null): Promise<ProviderEvent> {
      const event = (await verifyStripeSignature(rawBody, header, config.webhookSecret)) as Partial<ProviderEvent>;
      if (!event || typeof event.id !== 'string' || typeof event.type !== 'string' || !event.data?.object) {
        throw new SignatureError('not a Stripe event');
      }
      return { id: event.id, type: event.type, created: Number(event.created) || 0, data: event.data as ProviderEvent['data'] };
    },
  };
}
