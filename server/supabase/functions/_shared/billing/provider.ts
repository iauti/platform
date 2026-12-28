// Generated from packages/billing/src/provider.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The payments port: everything billing needs from a payment provider. The Stripe adapter
 * (./stripe) implements it over fetch; ./fake implements it in memory for tests.
 */

export interface CheckoutRequest {
  accountId: string;
  /** The account's Stripe customer, when it has one (a second checkout reuses it). */
  customerId: string | null;
  /** Prefills Checkout for a new customer. */
  email: string | null;
  /** A catalogue lookup key (pro_monthly_eur, …), already resolved to the configured one. */
  lookupKey: string;
  /** The plan the lookup key sells, recorded on the session and the subscription. */
  plan: string;
  /** The plan's name, for Checkout's consent line ("ask for Indie to start now"). */
  planName: string;
  successUrl: string;
  cancelUrl: string;
  /** The terms page, linked in Checkout's consent line. */
  termsUrl?: string;
}

export interface PortalRequest {
  customerId: string;
  returnUrl: string;
  /** Open the portal on "change plan" for this subscription (moving between paid plans). */
  updateSubscriptionId?: string;
}

export interface ProviderEvent {
  id: string;
  type: string;
  /** Unix seconds. */
  created: number;
  data: { object: Record<string, unknown> };
}

/** The latest invoice of a subscription and the payment that settled it. */
export interface PaidInvoice {
  id: string;
  /** Stripe's `status === 'paid'`. */
  paid: boolean;
  /** Minor units (cents), VAT included. */
  amountPaid: number;
  currency: string;
  /** What a refund is made against: the payment intent, or a charge on older payments. */
  paymentIntentId: string | null;
  chargeId: string | null;
}

/** What the withdrawal needs to know about a subscription. Times are Unix seconds. */
export interface SubscriptionDetails {
  id: string;
  status: string | null;
  /** When the subscription (the contract) started: Stripe's `start_date`. */
  startDate: number;
  periodStart: number | null;
  periodEnd: number | null;
  lookupKey: string | null;
  interval: 'month' | 'year' | null;
  latestInvoice: PaidInvoice | null;
}

export interface RefundRequest {
  paymentIntentId: string | null;
  chargeId: string | null;
  /** Minor units (cents). */
  amount: number;
  metadata: Record<string, string>;
  /** Sent as Stripe's Idempotency-Key: a retried request creates no second refund. */
  idempotencyKey: string;
}

export interface PaymentProvider {
  createCheckout(request: CheckoutRequest): Promise<{ url: string }>;
  createPortal(request: PortalRequest): Promise<{ url: string }>;
  /** The subscription with its latest invoice, or null when Stripe does not know it. */
  getSubscription(subscriptionId: string): Promise<SubscriptionDetails | null>;
  /** Cancels at once: no proration, no final invoice. */
  cancelSubscription(subscriptionId: string, options: { idempotencyKey: string }): Promise<void>;
  /** Refunds part of a payment; a withdrawal refund already made for it is returned instead. */
  createRefund(request: RefundRequest): Promise<{ id: string }>;
  /** Verifies the raw webhook body and its signature header; throws SignatureError. */
  verifyWebhook(rawBody: string, signatureHeader: string | null): Promise<ProviderEvent>;
}

export class ProviderError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'ProviderError';
  }
}
