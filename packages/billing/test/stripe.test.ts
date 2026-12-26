import { describe, expect, it } from 'vitest';
import { ProviderError, SignatureError, formEncode, signStripePayload, stripeProvider } from '../src';

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };

function fakeFetch(responses: Record<string, unknown>, calls: Call[]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? 'GET', headers: init?.headers as Record<string, string>, body: init?.body as string | undefined });
    const key = Object.keys(responses).find((k) => url.includes(k));
    const body = key ? responses[key] : { error: { code: 'resource_missing', message: 'nope' } };
    return new Response(JSON.stringify(body), { status: key ? 200 : 404 });
  }) as typeof fetch;
}

describe('stripe adapter', () => {
  it('creates a subscription Checkout Session from a lookup key', async () => {
    const calls: Call[] = [];
    const stripe = stripeProvider({
      secretKey: 'sk_test_x',
      webhookSecret: 'whsec_x',
      fetch: fakeFetch({ '/v1/prices': { data: [{ id: 'price_123', currency: 'eur' }] }, '/v1/checkout/sessions': { url: 'https://checkout.stripe.com/c/1' } }, calls),
    });
    const out = await stripe.createCheckout({ accountId: 'acct-1', customerId: null, email: 'a@b.c', lookupKey: 'pro_monthly_eur', successUrl: 'https://d/s', cancelUrl: 'https://d/c' });
    expect(out.url).toBe('https://checkout.stripe.com/c/1');
    expect(calls[0]!.url).toContain('lookup_keys%5B0%5D=pro_monthly_eur');
    expect(calls[0]!.headers.authorization).toBe('Bearer sk_test_x');
    const form = new URLSearchParams(calls[1]!.body);
    expect(Object.fromEntries(form)).toMatchObject({
      mode: 'subscription',
      'line_items[0][price]': 'price_123',
      'line_items[0][quantity]': '1',
      client_reference_id: 'acct-1',
      'subscription_data[metadata][account_id]': 'acct-1',
      customer_email: 'a@b.c',
      success_url: 'https://d/s',
    });
    expect(form.has('customer')).toBe(false);
    expect(form.has('customer_update[name]')).toBe(false);
  });

  it('reuses an existing customer instead of the email', async () => {
    const calls: Call[] = [];
    const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: fakeFetch({ '/v1/prices': { data: [{ id: 'p' }] }, '/v1/checkout/sessions': { url: 'u' } }, calls) });
    await stripe.createCheckout({ accountId: 'a', customerId: 'cus_1', email: 'x@y.z', lookupKey: 'k', successUrl: 's', cancelUrl: 'c' });
    const form = new URLSearchParams(calls[1]!.body);
    expect(form.get('customer')).toBe('cus_1');
    expect(form.has('customer_email')).toBe(false);
    // tax_id_collection with an existing customer needs customer_update[name]
    expect(form.get('tax_id_collection[enabled]')).toBe('true');
    expect(form.get('customer_update[name]')).toBe('auto');
    expect(form.get('customer_update[address]')).toBe('auto');
    expect(form.get('automatic_tax[enabled]')).toBe('true');
  });

  it('links the terms in the consent line for consumers', async () => {
    const calls: Call[] = [];
    const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: fakeFetch({ '/v1/prices': { data: [{ id: 'p' }] }, '/v1/checkout/sessions': { url: 'u' } }, calls) });
    await stripe.createCheckout({ accountId: 'a', customerId: null, email: null, lookupKey: 'k', successUrl: 's', cancelUrl: 'c', termsUrl: 'https://platform.iautilabs.com/terms' });
    const msg = new URLSearchParams(calls[1]!.body).get('custom_text[submit][message]');
    expect(msg).toContain('[terms](https://platform.iautilabs.com/terms)');
    expect(msg).toContain('withdraw within 14 days');
  });

  it('a missing price is a clear error', async () => {
    const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: fakeFetch({ '/v1/prices': { data: [] } }, []) });
    await expect(stripe.createCheckout({ accountId: 'a', customerId: null, email: null, lookupKey: 'pro_yearly_eur', successUrl: 's', cancelUrl: 'c' })).rejects.toMatchObject({ code: 'price_not_found' });
  });

  it('passes the portal configuration when one is set', async () => {
    const calls: Call[] = [];
    const stripe = stripeProvider({
      secretKey: 'sk',
      webhookSecret: 'w',
      portalConfiguration: 'bpc_platform',
      fetch: fakeFetch({ '/v1/billing_portal/sessions': { url: 'https://billing.stripe.com/p/2' } }, calls),
    });
    await stripe.createPortal({ customerId: 'cus_1', returnUrl: 'https://d/b' });
    expect(Object.fromEntries(new URLSearchParams(calls[0]!.body))).toEqual({ customer: 'cus_1', return_url: 'https://d/b', configuration: 'bpc_platform' });
    const blank = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', portalConfiguration: '', fetch: fakeFetch({ '/v1/billing_portal/sessions': { url: 'u' } }, calls) });
    await blank.createPortal({ customerId: 'cus_1', returnUrl: 'https://d/b' });
    expect(new URLSearchParams(calls[1]!.body).has('configuration')).toBe(false);
  });

  it('creates a portal session; Stripe errors become ProviderError', async () => {
    const calls: Call[] = [];
    const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: fakeFetch({ '/v1/billing_portal/sessions': { url: 'https://billing.stripe.com/p/1' } }, calls) });
    expect(await stripe.createPortal({ customerId: 'cus_1', returnUrl: 'https://d/b' })).toEqual({ url: 'https://billing.stripe.com/p/1' });
    expect(new URLSearchParams(calls[0]!.body).get('customer')).toBe('cus_1');
    expect(new URLSearchParams(calls[0]!.body).has('configuration')).toBe(false);
    const broken = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: fakeFetch({}, []) });
    await expect(broken.createPortal({ customerId: 'c', returnUrl: 'r' })).rejects.toBeInstanceOf(ProviderError);
    await expect(stripeProvider({ secretKey: '', webhookSecret: 'w' }).createPortal({ customerId: 'c', returnUrl: 'r' })).rejects.toMatchObject({ code: 'not_configured' });
  });

  it('verifies webhooks with the endpoint secret', async () => {
    const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'whsec_e' });
    const body = JSON.stringify({ id: 'evt_1', type: 'customer.subscription.updated', created: 5, data: { object: { id: 'sub' } } });
    const event = await stripe.verifyWebhook(body, await signStripePayload(body, 'whsec_e'));
    expect(event).toMatchObject({ id: 'evt_1', created: 5 });
    await expect(stripe.verifyWebhook(body, await signStripePayload(body, 'whsec_other'))).rejects.toBeInstanceOf(SignatureError);
    const notEvent = '{"hello":1}';
    await expect(stripe.verifyWebhook(notEvent, await signStripePayload(notEvent, 'whsec_e'))).rejects.toThrow(/not a Stripe event/);
  });

  it('form-encodes and drops empty values', () => {
    expect(formEncode({ a: 1, b: null, c: undefined, 'd[e]': 'x y', f: true })).toBe('a=1&d%5Be%5D=x+y&f=true');
  });
});
