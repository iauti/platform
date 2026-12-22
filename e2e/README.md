# IAUTI Platform e2e

End-to-end suite for the live dashboard (https://platform.iautilabs.com) and the public app API
(`…/functions/v1/platform-api/v1`), on [e2e](https://e2e.com/docs) with the `@e2e-dev/web` engine.
Kept out of `pnpm -r test`: it runs only when you ask.

## Run

```sh
pnpm --filter @iauti/platform-e2e e2e:install-browser   # once: Chromium headless shell
pnpm --filter @iauti/platform-e2e test:e2e              # whole suite against production
pnpm --filter @iauti/platform-e2e test:e2e --tag api    # one group (public, onboarding, manifest,
                                                        # feedback, settings, api, billing, stripe, agent)
```

`scripts/run.mjs` reads three keys from the environment, or from the macOS keychain when unset, into
the e2e process only. It prints set/missing, never the values:

| Env var                     | Keychain (`security find-generic-password -s … -a <ENV> -w`) | Needed for                     |
| --------------------------- | ------------------------------------------------------------- | ------------------------------ |
| `SUPABASE_SERVICE_ROLE_KEY` | `iauti-platform-service-role`                                 | everything (setup, teardown)   |
| `STRIPE_SECRET_KEY`         | `iauti-platform-stripe-test`                                  | `stripe` tests (test mode only) |
| `AI_GATEWAY_API_KEY`        | `iauti-platform-ai-gateway`                                   | `agent` tests                  |

All three are registered as e2e `secrets`, so reports and traces redact them. The service key and the
Stripe key stay in the runner's `platform` service; tests get only its functions. Without the Stripe
or a model those tests are skipped.

**Agent model.** On your own Mac the agent steps use your **Codex CLI login** (ChatGPT
subscription, `~/.codex/auth.json`), model `gpt-6-luna`: no API key and no gateway spend. The tokens
go to e2e read-only through `E2E_OAUTH_CREDENTIALS`, so e2e never refreshes and rotates the Codex
login; if it has expired, run `codex` once. Without a Codex login (CI) they use the Vercel AI
Gateway key, model `anthropic/claude-haiku-5-5`. `E2E_AGENT=codex|gateway|none` forces one,
`E2E_MODEL` overrides the model; ≤ 15 model calls per test. A Claude Code login cannot drive the
agent: the Claude Code AI SDK provider ignores the tools e2e hands the model.

Local dashboard: run `next dev` against the production Supabase project (anon key) and set
`E2E_DASHBOARD_URL=http://localhost:4410`. `E2E_SUPABASE_URL` points the API checks elsewhere.

Reports go to `e2e/.e2e/` (list on stdout, `junit.xml`, `summary.md`, traces and videos of failures).
A trace holds the one-time magic-link token of the sign-in; it is single-use and expires.

## What it covers

- **public**: login page; a signed-out `/p/…` redirects to `/login?next=…`; a bad callback token.
- **onboarding**: the add-app wizard prefilled from the App Store, key shown on Done; the Free plan
  refuses a second app; an unknown report shows "Report not found".
- **manifest**: JSON editor resize, edit, publish revision 2, history; `GET /v1/manifest` 200 then 304
  with `If-None-Match`.
- **feedback**: report with a PNG (dropped on Free: `attachmentsDropped`), idempotent retry, reply from
  the inbox, read it and answer through the thread API.
- **settings**: notification toggles save and persist.
- **api**: 413 long message / too many attachments, 415 bad type, 401 unknown and malformed key.
- **billing / stripe**: Free usage table; Upgrade reaches Stripe Checkout; test card 4242 checkout; Pro
  via the webhook; Pro keeps screenshots and sniffs bytes; cancel in the portal → "Pro until …".
- **agent**: model-driven navigation and an assertion on the billing page.

## Data hygiene

Everything runs as `e2e@iautilabs.com` (created confirmed through the admin API if missing, refused
if it is a platform admin) in projects whose slugs start with `e2e-`. The `platform` service cleans
before and after the run: it deletes the e2e user's projects (cascading manifests, history, reports,
messages, installs, preferences), their storage objects and rate-limit rows, cancels and deletes the
user's Stripe **test** customers, and puts the account back on Free. It aborts if the user is a member
of any project not prefixed `e2e-`, and never touches other projects or users. Billing mails go to
the e2e address.

## CI

`.github/workflows/e2e.yml`, manual (`workflow_dispatch`) only, with the three keys as repository
secrets of the same names.
