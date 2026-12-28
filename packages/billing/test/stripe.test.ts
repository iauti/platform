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
    const out = await stripe.createCheckout({ accountId: 'acct-1', customerId: null, email: 'a@b.c', lookupKey: 'pro_monthly_eur', successUrl: 'https://d/s', cancelUrl: 'https://d/c', plan: 'pro', planName: 'Pro' });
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
    await stripe.createCheckout({ accountId: 'a', customerId: 'cus_1', email: 'x@y.z', lookupKey: 'k', successUrl: 's', cancelUrl: 'c', plan: 'pro', planName: 'Pro' });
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
    await stripe.createCheckout({ accountId: 'a', customerId: null, email: null, lookupKey: 'k', successUrl: 's', cancelUrl: 'c', termsUrl: 'https://platform.iautilabs.com/terms', plan: 'indie', planName: 'Indie' });
    const msg = new URLSearchParams(calls[1]!.body).get('custom_text[submit][message]');
    expect(msg).toContain('[terms](https://platform.iautilabs.com/terms)');
    expect(msg).toContain('withdraw within 14 days');
    expect(msg).toContain('ask for Indie to start now');
    expect(new URLSearchParams(calls[1]!.body).get('metadata[plan]')).toBe('indie');
  });

  it('a missing price is a clear error', async () => {
    const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: fakeFetch({ '/v1/prices': { data: [] } }, []) });
    await expect(stripe.createCheckout({ accountId: 'a', customerId: null, email: null, lookupKey: 'pro_yearly_eur', successUrl: 's', cancelUrl: 'c', plan: 'pro', planName: 'Pro' })).rejects.toMatchObject({ code: 'price_not_found' });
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

  describe('withdrawal', () => {
    /** Answers by "METHOD /path" (query stripped); unknown routes are Stripe 404s. */
    function routes(table: Record<string, unknown>, calls: Call[]): typeof fetch {
      return (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        calls.push({ url, method, headers: init?.headers as Record<string, string>, body: init?.body as string | undefined });
        const key = `${method} ${new URL(url).pathname}`;
        const found = key in table;
        return new Response(JSON.stringify(found ? table[key] : { error: { code: 'resource_missing', message: 'No such thing' } }), { status: found ? 200 : 404 });
      }) as typeof fetch;
    }
    const sub = (latest: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
      id: 'sub_1',
      status: 'active',
      start_date: 1_766_221_200,
      items: { data: [{ current_period_start: 1_766_221_200, current_period_end: 1_768_899_600, price: { lookup_key: 'pro_monthly_eur', recurring: { interval: 'month' } } }] },
      latest_invoice: latest,
      ...over,
    });

    it('reads the subscription with its latest invoice (API before 2025-03-31: payment_intent on the invoice)', async () => {
      const calls: Call[] = [];
      const stripe = stripeProvider({
        secretKey: 'rk_test_x',
        webhookSecret: 'w',
        fetch: routes({ 'GET /v1/subscriptions/sub_1': sub({ id: 'in_1', status: 'paid', amount_paid: 1900, currency: 'eur', payment_intent: 'pi_1', charge: 'ch_1' }, { current_period_start: 1_766_221_200, current_period_end: 1_768_899_600 }) }, calls),
      });
      expect(await stripe.getSubscription('sub_1')).toEqual({
        id: 'sub_1',
        status: 'active',
        startDate: 1_766_221_200,
        periodStart: 1_766_221_200,
        periodEnd: 1_768_899_600,
        lookupKey: 'pro_monthly_eur',
        interval: 'month',
        latestInvoice: { id: 'in_1', paid: true, amountPaid: 1900, currency: 'eur', paymentIntentId: 'pi_1', chargeId: 'ch_1' },
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]!.method).toBe('GET');
      expect(new URL(calls[0]!.url).searchParams.get('expand[0]')).toBe('latest_invoice');
    });

    it('finds the payment under /v1/invoice_payments on newer API versions', async () => {
      const calls: Call[] = [];
      const stripe = stripeProvider({
        secretKey: 'sk',
        webhookSecret: 'w',
        fetch: routes(
          {
            'GET /v1/subscriptions/sub_1': sub({ id: 'in_2', status: 'paid', amount_paid: 19000, currency: 'eur' }),
            'GET /v1/invoice_payments': { data: [{ id: 'inpay_1', payment: { type: 'payment_intent', payment_intent: 'pi_9' } }] },
          },
          calls,
        ),
      });
      const out = await stripe.getSubscription('sub_1');
      expect(out?.periodEnd).toBe(1_768_899_600);
      expect(out?.latestInvoice).toEqual({ id: 'in_2', paid: true, amountPaid: 19000, currency: 'eur', paymentIntentId: 'pi_9', chargeId: null });
      expect(Object.fromEntries(new URL(calls[1]!.url).searchParams)).toEqual({ invoice: 'in_2', status: 'paid', limit: '1' });
    });

    it('an unknown subscription is null; other errors throw', async () => {
      const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: routes({}, []) });
      expect(await stripe.getSubscription('sub_gone')).toBeNull();
      const broken = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: (async () => new Response('{}', { status: 500 })) as typeof fetch });
      await expect(broken.getSubscription('sub_1')).rejects.toBeInstanceOf(ProviderError);
    });

    it('cancels now without proration or a final invoice, with an idempotency key', async () => {
      const calls: Call[] = [];
      const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: routes({ 'DELETE /v1/subscriptions/sub_1': { id: 'sub_1', status: 'canceled' } }, calls) });
      await stripe.cancelSubscription('sub_1', { idempotencyKey: 'withdrawal-cancel-sub_1' });
      expect(calls[0]!.method).toBe('DELETE');
      expect(calls[0]!.body).toBeUndefined();
      expect(Object.fromEntries(new URL(calls[0]!.url).searchParams)).toEqual({ prorate: 'false', invoice_now: 'false' });
      expect(calls[0]!.headers['idempotency-key']).toBe('withdrawal-cancel-sub_1');
    });

    it('refunds part of the payment intent with the withdrawal metadata', async () => {
      const calls: Call[] = [];
      const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: routes({ 'GET /v1/refunds': { data: [] }, 'POST /v1/refunds': { id: 're_1' } }, calls) });
      const out = await stripe.createRefund({ paymentIntentId: 'pi_1', chargeId: 'ch_1', amount: 1655, metadata: { account_id: 'acct-1', reason: 'withdrawal' }, idempotencyKey: 'withdrawal-refund-sub_1' });
      expect(out).toEqual({ id: 're_1' });
      expect(Object.fromEntries(new URL(calls[0]!.url).searchParams)).toEqual({ payment_intent: 'pi_1', limit: '100' });
      expect(calls[1]!.headers['idempotency-key']).toBe('withdrawal-refund-sub_1');
      expect(calls[1]!.headers['content-type']).toBe('application/x-www-form-urlencoded');
      expect(Object.fromEntries(new URLSearchParams(calls[1]!.body))).toEqual({
        payment_intent: 'pi_1',
        amount: '1655',
        reason: 'requested_by_customer',
        'metadata[account_id]': 'acct-1',
        'metadata[reason]': 'withdrawal',
      });
    });

    it('refunds a charge when there is no payment intent', async () => {
      const calls: Call[] = [];
      const stripe = stripeProvider({ secretKey: 'sk', webhookSecret: 'w', fetch: routes({ 'GET /v1/refunds': { data: [] }, 'POST /v1/refunds': { id: 're_2' } }, calls) });
      await stripe.createRefund({ paymentIntentId: null, chargeId: 'ch_1', amount: 100, metadata: { reason: 'withdrawal' }, idempotencyKey: 'k' });
      expect(new URLSearchParams(calls[1]!.body).get('charge')).toBe('ch_1');
      expect(new URLSearchParams(calls[1]!.body).has('payment_intent')).toBe(false);
      await expect(stripe.createRefund({ paymentIntentId: null, chargeId: null, amount: 1, metadata: {}, idempotencyKey: 'k' })).rejects.toMatchObject({ code: 'no_payment' });
    });

    it('returns a withdrawal refund made earlier instead of a second one', async () => {
      const calls: Call[] = [];
      const stripe = stripeProvider({
        secretKey: 'sk',
        webhookSecret: 'w',
        fetch: routes({ 'GET /v1/refunds': { data: [{ id: 're_other', status: 'succeeded', metadata: {} }, { id: 're_old', status: 'succeeded', metadata: { reason: 'withdrawal' } }] } }, calls),
      });
      expect(await stripe.createRefund({ paymentIntentId: 'pi_1', chargeId: null, amount: 1655, metadata: { account_id: 'a', reason: 'withdrawal' }, idempotencyKey: 'k' })).toEqual({ id: 're_old' });
      expect(calls.map((c) => c.method)).toEqual(['GET']);
    });
  });

  it('form-encodes and drops empty values', () => {
    expect(formEncode({ a: 1, b: null, c: undefined, 'd[e]': 'x y', f: true })).toBe('a=1&d%5Be%5D=x+y&f=true');
  });
});
