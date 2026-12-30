// IAUTI Platform billing: Stripe Checkout, the Customer Portal and Stripe's webhook.
//
//   POST /functions/v1/billing/checkout  { interval: 'month' | 'year', returnPath? }  user JWT → { url }
//   POST /functions/v1/billing/portal    { returnPath? }                              user JWT → { url }
//   POST /functions/v1/billing/withdraw  { name, email? }                             user JWT → { withdrawal }
//   POST /functions/v1/billing/webhook   Stripe events (Stripe-Signature)            → 200
//
// An edge function, not a Next route: the webhook writes plan state, which needs the service
// role, and that key (with the Stripe secrets) stays in Supabase; the dashboard never holds it.
// Deployed with --no-verify-jwt (Stripe sends no JWT); checkout and portal check the user's JWT here.
// All logic is in packages/billing (createBillingHandler), tested with fakes.
//
// Env: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, optional STRIPE_PRICE_<PLAN>_MONTHLY /
// STRIPE_PRICE_<PLAN>_YEARLY for INDIE, PRO and STUDIO (lookup keys, default <plan>_monthly_eur /
// <plan>_yearly_eur), optional
// STRIPE_PORTAL_CONFIGURATION (`bpc_…`, the customer portal configuration; unset = the Stripe
// account's default, set it when the account is shared with other products), DASHBOARD_URL,
// BREVO_API_KEY (welcome, plan-changed, payment-failed and withdrawal mail). Never logs keys,
// names, emails, amounts or payloads.
import { createBillingHandler, planOf, rpcBillingStore, stripeProvider, type RpcClient } from '../_shared/billing/index.ts';
import { billingEvents } from '../_shared/notifications/index.ts';
import { DASHBOARD_URL, env, notifierFor, serviceClient, waitUntil, withdrawalMailsFor } from '../_shared/server.ts';
import { reportEvent } from '../_shared/observe.ts';

const supabase = serviceClient();
const api = supabase.schema('ops_api') as unknown as RpcClient;
const notifier = notifierFor(api);

const handler = createBillingHandler({
  provider: stripeProvider({
    secretKey: env('STRIPE_SECRET_KEY'),
    webhookSecret: env('STRIPE_WEBHOOK_SECRET'),
    portalConfiguration: env('STRIPE_PORTAL_CONFIGURATION') || undefined,
  }),
  store: rpcBillingStore(api),
  dashboardUrl: DASHBOARD_URL,
  lookupKeyOverrides: {
    indie_monthly_eur: env('STRIPE_PRICE_INDIE_MONTHLY') || undefined,
    indie_yearly_eur: env('STRIPE_PRICE_INDIE_YEARLY') || undefined,
    pro_monthly_eur: env('STRIPE_PRICE_PRO_MONTHLY') || undefined,
    pro_yearly_eur: env('STRIPE_PRICE_PRO_YEARLY') || undefined,
    studio_monthly_eur: env('STRIPE_PRICE_STUDIO_MONTHLY') || undefined,
    studio_yearly_eur: env('STRIPE_PRICE_STUDIO_YEARLY') || undefined,
  },
  async authenticate(req) {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) return null;
    return { userId: data.user.id, email: data.user.email ?? null };
  },
  // Runs after the response via waitUntil; the notifier never throws.
  onOutcome: async (outcome) => {
    await Promise.all(billingEvents(outcome, (id) => planOf(id).name).map((event) => notifier.notify(event)));
  },
  // The withdrawal confirmation (durable medium) and the seller's copy, before the answer.
  onWithdrawal: withdrawalMailsFor(api),
  waitUntil,
  log: {
    info: (event, fields) => console.log(event, JSON.stringify(fields ?? {})),
    error: (event, fields) => {
      console.error(event, JSON.stringify(fields ?? {}));
      reportEvent('billing', event);
    },
  },
});

Deno.serve(handler);
