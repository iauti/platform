// Trimmed Stripe events, shaped like the 2025+ API (period on the item, invoice.parent).
export const ACCOUNT = 'acct-1';

export const checkoutCompleted = {
  id: 'evt_checkout_1',
  type: 'checkout.session.completed',
  created: 1_766_400_000,
  data: {
    object: {
      id: 'cs_test_1',
      object: 'checkout.session',
      mode: 'subscription',
      status: 'complete',
      payment_status: 'paid',
      client_reference_id: ACCOUNT,
      customer: 'cus_1',
      subscription: 'sub_1',
      metadata: { account_id: ACCOUNT },
    },
  },
};

export const subscription = (status: string, over: Record<string, unknown> = {}) => ({
  id: 'sub_1',
  object: 'subscription',
  customer: 'cus_1',
  status,
  cancel_at_period_end: false,
  metadata: { account_id: ACCOUNT },
  items: { data: [{ id: 'si_1', current_period_end: 1_769_078_400, price: { id: 'price_1', lookup_key: 'pro_monthly_eur' } }] },
  ...over,
});

export const subscriptionEvent = (type: string, status: string, created: number, id = `evt_${type}_${created}`, over: Record<string, unknown> = {}) => ({
  id,
  type,
  created,
  data: { object: subscription(status, over) },
});

export const paymentFailed = {
  id: 'evt_invoice_failed_1',
  type: 'invoice.payment_failed',
  created: 1_766_500_000,
  data: {
    object: {
      id: 'in_1',
      object: 'invoice',
      customer: 'cus_1',
      parent: { type: 'subscription_details', subscription_details: { subscription: 'sub_1', metadata: { account_id: ACCOUNT } } },
    },
  },
};
