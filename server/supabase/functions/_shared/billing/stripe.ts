// Generated from packages/billing/src/stripe.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Stripe adapter over plain fetch (runs in Deno edge functions and Node). Form-encoded requests
 * to the REST API, as Stripe's own SDKs send them. Never logs keys or customer data.
 */
import type { CheckoutRequest, PaymentProvider, PortalRequest, ProviderEvent } from './provider.ts';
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

/** Stripe's form encoding; nested keys are spelled out by the caller (`line_items[0][price]`). */
export function formEncode(params: Params): string {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) body.append(k, String(v));
  return body.toString();
}

export function stripeProvider(config: StripeConfig): PaymentProvider {
  const doFetch = config.fetch ?? fetch;
  const base = (config.apiBase ?? 'https://api.stripe.com').replace(/\/$/, '');

  async function call<T>(method: 'GET' | 'POST', path: string, params: Params = {}): Promise<T> {
    if (!config.secretKey) throw new ProviderError(500, 'not_configured', 'STRIPE_SECRET_KEY is not set');
    const encoded = formEncode(params);
    const url = method === 'GET' && encoded ? `${base}${path}?${encoded}` : `${base}${path}`;
    const headers: Record<string, string> = { authorization: `Bearer ${config.secretKey}` };
    if (config.apiVersion) headers['stripe-version'] = config.apiVersion;
    if (method === 'POST') headers['content-type'] = 'application/x-www-form-urlencoded';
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

  return {
    async createCheckout(r: CheckoutRequest) {
      const price = await priceId(r.lookupKey);
      const session = await call<{ url?: string }>('POST', '/v1/checkout/sessions', {
        mode: 'subscription',
        'line_items[0][price]': price,
        'line_items[0][quantity]': 1,
        client_reference_id: r.accountId,
        'metadata[account_id]': r.accountId,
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
        // Consumers: asking for Pro to start now (14-day withdrawal right, see /terms §4).
        'custom_text[submit][message]': r.termsUrl
          ? `By subscribing you accept the [terms](${r.termsUrl}) and ask for Pro to start now. Consumers can still withdraw within 14 days and pay only for the days used.`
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
