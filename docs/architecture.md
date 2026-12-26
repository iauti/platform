# Server architecture: modules, ports and adapters

The SDKs are plugins (see [concepts](concepts.md)). The hosted side follows the same idea: each
concern is a small, platform-free TypeScript package with **a port** (an interface), **pure
domain logic**, **adapters** for real providers and **an in-memory fake**. The edge functions
and the dashboard only wire them together.

```
                    ┌──────────────────────── packages/ (pure TS, no platform imports) ─────────────────────────┐
                    │                                                                                            │
                    │  @iauti/platform-billing        @iauti/platform-mail         @iauti/platform-notifications │
                    │  plans, entitlements, gates     Mailer port, templates       events → decisions → channels │
                    │  PaymentProvider port           MailTransport port           Directory port, Channel port  │
                    │  BillingStore port              brevoTransport (fetch)       emailChannel(Mailer)          │
                    │  stripeProvider (fetch)         memoryTransport (fake)       rpcDirectory, memoryDirectory │
                    │  applyStripeEvent, handler                                                    │            │
                    │  rpcBillingStore, fakes                         ▲ imports the Mailer port ────┘            │
                    └─────────────▲────────────────────────▲──────────┼──────────────────────────────────────────┘
                                  │ by package name        │ vendored copy (functions/_shared, pnpm vendor:server)
                    apps/dashboard (Next.js)          server/supabase/functions (Deno)
                    Billing page, limits, wizard      billing/       checkout, portal, Stripe webhook
                    gate, history window,             platform-api/  screenshots by plan, feedback events
                    notification toggles              _shared/server.ts  env, service client, notifier wiring
```

Who imports whom:

| Module | Imports | Never imports |
|---|---|---|
| `billing` | nothing | mail, notifications, Supabase, Stripe SDK, Deno, Next |
| `mail` | nothing (the theme only in its tests) | billing, notifications |
| `notifications` | `mail` (the `Mailer` port and template ids) | billing (billing outcomes are read structurally by `billingEvents`) |
| `push` | nothing | billing (the plan gate is in SQL and in `billing`), Supabase, provider SDKs |
| dashboard | `billing` (gates, catalogue), `notifications` (preference labels), `push` (message rules, provider fields) | Stripe, the service role, provider credentials |
| edge functions | the vendored copies in `_shared/` | anything outside `supabase/functions` |

Provider SDKs stay behind adapters: Stripe and Brevo are called with `fetch`, so the same code
runs in Deno, Node and tests.

## Billing (`packages/billing`)

- **Catalogue** (`plans.ts`): Free and Pro, defined once. Prices are Stripe **lookup keys**
  (`pro_monthly_eur`, `pro_yearly_eur`), never price ids; amounts live in Stripe.
- **Gates** (`gates.ts`): `entitlements(plan)` and decisions (`{ allowed: true }` or
  `{ allowed: false, reason, limit, message }`) shared by the API and the dashboard.
- **Ports**: `PaymentProvider` (checkout, portal, verify webhook; for the withdrawal: read a
  subscription, cancel it, refund) and `BillingStore` (accounts, processed events, withdrawals). Adapters: `stripeProvider` over fetch, `rpcBillingStore` over the
  `ops_api.billing_*` SQL functions. Fakes: `fakePaymentProvider`, `memoryBillingStore`.
- **Webhook** (`webhook.ts`): `applyStripeEvent` maps `checkout.session.completed`,
  `customer.subscription.created|updated|deleted` and `invoice.payment_failed` to plan state.
  Idempotent (processed event ids in `ops.billing_events`) and order-safe (an event older than
  the last applied one changes nothing). Signatures are HMAC-SHA256 with Web Crypto (`signature.ts`).
- **HTTP** (`http.ts`): `createBillingHandler(deps)` is the whole edge function as
  `(Request) => Response`.
- **Withdrawal** (`withdrawal.ts`): the EU right of withdrawal (§13a FAGG). The 14-day window from
  the subscription's `start_date` and the pro-rata refund, used by `POST /withdraw` and the
  dashboard's "Withdraw from contract here". See [server/README.md](../server/README.md#withdrawal).

### What is enforced where

| Rule | Free | Pro | Enforced in |
|---|---|---|---|
| Apps per account | 1 | unlimited | the database: `ops.create_app` / `ops.create_project` raise `PT402` (HTTP 402) via `ops.check_app_limit`; the wizard shows the same gate first. Existing apps over the limit keep working (only creating a new one is refused). Platform admins are not limited. |
| Screenshots with feedback | dropped | stored | `platform-api` `POST /v1/reports`: on Free the report is **stored without its attachments** and answered `201 { threadToken, attachmentsDropped: n }`. Not a 403: the SDK would drop or retry the whole report, and the text is what matters. |
| History | 30 days | 365 days | the database: RLS on reports, messages, installs and install days reads `ops.history_since(project)` (from `ops.plan_history_days`), and `daily_active` / `version_breakdown` clamp their range; the dashboard queries use the same window. Data is kept; only what is readable is limited. Platform admins see everything. |
| Monthly active installs | ~1,000 | ~25,000 | **soft**: a warning on every project page from 80 %, and on the Billing page; on Free the owner gets a mail at 80 % and at 100 %, once per step and month (the `jobs` function, daily via pg_cron, switchable in settings). Check-ins and reports are always accepted. |
| Team members | owner only | yes | the database: `ops_api.team_create_invite` and `ops.accept_invite` raise `PT402` via `ops.check_team_members` (the accept re-checks the owner's plan); the settings page shows the same gate (`canInvite`). Owners invite by email (the `team` function mails a 7-day link; only a hash of the token is stored), withdraw invites and remove members; members can leave. |

Plan state: one `ops.accounts` row per owner (the user who creates apps); `ops.projects.account_id`
points at it. Members of the account's projects can read it; only `service_role` (the webhook)
writes it. Every new user starts on Free. The webhook is an **edge function** (not a Next route)
because writing plan state needs the service role, and that key and the Stripe secrets stay in
Supabase; the dashboard keeps using the signed-in user's session only.

`ops.plan_app_limit` is the one copy of the catalogue in SQL; `packages/billing/test/sql-mirror.test.ts`
fails when it disagrees with `plans.ts`. Change both together (a new migration).

## Mail (`packages/mail`)

- **Port** `Mailer.send({ to, template, params, replyTo?, tags? })`; `template` is a key of
  `templates` and `params` is typed per template.
- **Templates** (`templates.ts`): typed functions returning `{ subject, html, text }` in the light
  IAUTI Platform look (`brand.ts`, colours checked against `@iauti/platform-theme`). Sender
  `no-reply@iautilabs.com`, replies to `support@iautilabs.com`. No user-written content (report
  text, replies, emails) goes into a mail: mails link to the dashboard.
- **Adapters**: `brevoTransport` (`POST https://api.brevo.com/v3/smtp/email`, header `api-key`),
  `memoryTransport` (records, can simulate an outage).
- Supabase Auth mail (magic link, invite) uses the same layout: `src/auth.ts` generates
  `server/supabase/templates/*.html`, which `config.toml` references (`supabase config push`
  applies them; Auth itself sends through Brevo SMTP).

## Notifications (`packages/notifications`)

- **Events** (`events.ts`): `feedback.received`, `thread.replied`, `billing.plan_changed`,
  `billing.pro_started` (the welcome mail, the contract confirmation, once per subscription),
  `billing.payment_failed`, `usage.near_limit`. Withdrawal mails go through `withdrawalMailer`
  (to the address the customer gave, and a copy to the seller). Ids only, so logging an event type is always safe.
- **Decisions** (`decide.ts`): event + audience → deliveries. Members' preferences decide feedback
  and replies (default on); billing and usage mail always reaches the account owner.
  `channelsFor` is the seam for push, webhooks or Slack: add a `ChannelId`, a preference and a
  `Channel` adapter.
- **Ports**: `Directory` (who is in a project or owns an account; `rpcDirectory` over
  `ops_api.notification_*`) and `Channel` (`emailChannel(mailer)`).
- **Notifier**: `createNotifier(...).notify(event)` never throws; `dispatch(notifier, events, waitUntil)`
  is fire and forget. The API emits events **after** its write succeeded and answers at once;
  mail runs in `EdgeRuntime.waitUntil`. Logs carry event type, channel and counts, never
  addresses, content or keys.
- Who emits: `platform-api` (new report, user reply), the billing webhook (plan changed, payment
  failed). `usage.near_limit` has its event, decision and template, but nothing emits it yet: it
  wants a daily job (pg_cron calling a function) rather than the check-in path.

Preferences: `ops.notification_preferences (project_id, user_id, feedback, replies)`; no row means
on. Members edit their own row in project Settings (RLS: own row, member of the project).

## Push reminders (`packages/push`)

Update reminders to outdated installs (spec §13), run by the `push` edge function.

- **Pure**: token type (`inferTokenType`, spec §13.1), push text from the manifest's update
  message (`messageFromManifest`, markdown read as plain), locale pick (spec §10), the payload
  `{ iauti: { type: 'update', target, storeUrl } }`.
- **Crypto over WebCrypto**: provider credentials sealed with AES-256-GCM (`PUSH_SECRETS_KEY`,
  bound to `push:<project>:<provider>`), ES256 JWTs for APNs, RS256 for Google OAuth, HMAC-SHA256
  webhook signatures.
- **Senders** (one `Sender` port, `fetch` only): `apnsSender`, `fcmSender`, `expoSender` (Pro,
  "IAUTI Cloud"), `webhookSender`, `oneSignalSender` (every plan, the customer's own provider).
- **Store port** `PushStore` over `ops_api.push_*` (`rpcPushStore`); the database picks the
  audience, claims installs under the 7-day cap and keeps counts. `deliverSend` loops claim →
  send → record; `runAutoReminders` turns `ops_api.push_auto_candidates()` into sends keyed per
  version. `createPushHandler` is the whole function; `fakePushStore` the fake.

## Testing each module with fakes

```bash
pnpm --filter @iauti/platform-billing test        # gates, Stripe adapter (fake fetch), signatures (openssl fixture), webhook mapping, handler
pnpm --filter @iauti/platform-mail test           # templates, brand vs theme, Brevo payload and errors, auth templates
pnpm --filter @iauti/platform-notifications test  # decisions, notifier with memoryMailer + memoryDirectory, vendored copies current
pnpm --filter @iauti/platform-push test           # token types (conformance), crypto, every sender (fake fetch), handler with fakePushStore
pnpm --filter dashboard test                      # billing view, wizard gate (mocked rpc), preference form, push forms
```

Compose across modules with the fakes, no network:

```ts
import { createBillingHandler, fakePaymentProvider, memoryBillingStore, signStripePayload } from '@iauti/platform-billing';
import { memoryMailer } from '@iauti/platform-mail';
import { billingEvents, createNotifier, emailChannel, memoryDirectory } from '@iauti/platform-notifications';

const { mailer, sent } = memoryMailer();
const notifier = createNotifier({ directory: memoryDirectory({ accounts: { a1: { owner, projectSlug: 'app' } } }), channels: [emailChannel(mailer)], dashboardUrl });
const handler = createBillingHandler({
  provider: fakePaymentProvider({ webhookSecret: 'whsec_test' }),
  store: memoryBillingStore([account]),
  authenticate: async () => ({ userId: 'u1', email: null }),
  dashboardUrl,
  onOutcome: async (o) => { await Promise.all(billingEvents(o, (id) => id).map((e) => notifier.notify(e))); },
});
const body = JSON.stringify(event);
await handler(new Request('https://x/billing/webhook', { method: 'POST', body, headers: { 'stripe-signature': await signStripePayload(body, 'whsec_test') } }));
// sent[0].subject === 'Your IAUTI Platform plan is now Pro'
```

## Sharing code with the edge functions

`supabase functions deploy` bundles only what is under `supabase/functions`, and Deno wants
explicit `.ts` imports. `pnpm vendor:server` (`scripts/vendor-server-modules.mjs`) copies each
package's `src/` into `server/supabase/functions/_shared/<module>/`, adding `.ts` to relative
imports and turning `@iauti/platform-mail` into `../mail/index.ts`. The packages are the source
of truth; never edit the copies. A test (`packages/notifications/test/vendored.test.ts`) fails
while a copy is stale. `_shared/server.ts` is hand-written wiring (env, service client,
notifier).
