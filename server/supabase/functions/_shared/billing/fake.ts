// Generated from packages/billing/src/fake.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** In-memory fakes of the billing ports, for tests and local runs without Stripe. */
import type { BillingAccount, AccountPatch } from './account.ts';
import type { CheckoutRequest, PaymentProvider, PortalRequest, ProviderEvent } from './provider.ts';
import { verifyStripeSignature } from './signature.ts';
import type { AccountRef, BillingStore } from './store.ts';

export interface MemoryBillingStore extends BillingStore {
  accounts: Map<string, BillingAccount>;
  processed: Map<string, string>;
  /** Unknown-account deliveries per event id. */
  unknown: Map<string, { type: string; attempts: number }>;
}

export function newAccount(id: string, ownerId: string, over: Partial<BillingAccount> = {}): BillingAccount {
  return {
    id,
    ownerId,
    plan: 'free',
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    subscriptionStatus: null,
    priceLookupKey: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    stripeEventAt: null,
    ...over,
  };
}

export function memoryBillingStore(seed: BillingAccount[] = []): MemoryBillingStore {
  const accounts = new Map(seed.map((a) => [a.id, { ...a }]));
  const processed = new Map<string, string>();
  const unknown = new Map<string, { type: string; attempts: number }>();
  let next = accounts.size + 1;
  const find = (pred: (a: BillingAccount) => boolean) => [...accounts.values()].find(pred) ?? null;
  return {
    accounts,
    processed,
    unknown,
    async findAccount(ref: AccountRef) {
      const byId = ref.accountId ? accounts.get(ref.accountId) : undefined;
      if (byId) return byId;
      const bySub = ref.subscriptionId ? find((a) => a.stripeSubscriptionId === ref.subscriptionId) : null;
      if (bySub) return bySub;
      return ref.customerId ? find((a) => a.stripeCustomerId === ref.customerId) : null;
    },
    async accountForUser(userId: string) {
      const found = find((a) => a.ownerId === userId);
      if (found) return found;
      const a = newAccount(`acct-${next++}`, userId);
      accounts.set(a.id, a);
      return a;
    },
    async updateAccount(id: string, patch: AccountPatch) {
      const a = accounts.get(id);
      if (!a) throw new Error(`no account ${id}`);
      accounts.set(id, { ...a, ...patch });
    },
    async hasProcessed(eventId: string) {
      return processed.has(eventId);
    },
    async markProcessed(eventId: string, type: string) {
      processed.set(eventId, type);
      unknown.delete(eventId);
    },
    async recordUnknown(eventId: string, type: string) {
      if (processed.has(eventId)) return;
      unknown.set(eventId, { type, attempts: (unknown.get(eventId)?.attempts ?? 0) + 1 });
    },
  };
}

export interface FakePaymentProvider extends PaymentProvider {
  checkouts: CheckoutRequest[];
  portals: PortalRequest[];
}

/** Records checkouts and portal sessions; verifies webhooks with a real signature check against `webhookSecret`. */
export function fakePaymentProvider({ webhookSecret = 'whsec_test' }: { webhookSecret?: string } = {}): FakePaymentProvider {
  const checkouts: CheckoutRequest[] = [];
  const portals: PortalRequest[] = [];
  return {
    checkouts,
    portals,
    async createCheckout(r) {
      checkouts.push(r);
      return { url: `https://checkout.stripe.test/c/${checkouts.length}?key=${encodeURIComponent(r.lookupKey)}` };
    },
    async createPortal(r) {
      portals.push(r);
      return { url: `https://billing.stripe.test/p/${portals.length}` };
    },
    async verifyWebhook(rawBody, header) {
      return (await verifyStripeSignature(rawBody, header, webhookSecret)) as ProviderEvent;
    },
  };
}
