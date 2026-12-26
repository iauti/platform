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
  successUrl: string;
  cancelUrl: string;
  /** The terms page, linked in Checkout's consent line. */
  termsUrl?: string;
}

export interface PortalRequest {
  customerId: string;
  returnUrl: string;
}

export interface ProviderEvent {
  id: string;
  type: string;
  /** Unix seconds. */
  created: number;
  data: { object: Record<string, unknown> };
}

export interface PaymentProvider {
  createCheckout(request: CheckoutRequest): Promise<{ url: string }>;
  createPortal(request: PortalRequest): Promise<{ url: string }>;
  /** Verifies the raw webhook body and its signature header; throws SignatureError. */
  verifyWebhook(rawBody: string, signatureHeader: string | null): Promise<ProviderEvent>;
}

export class ProviderError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = 'ProviderError';
  }
}
