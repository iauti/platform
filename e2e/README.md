# IAUTI Platform e2e

End-to-end suite for the live dashboard (https://platform.iautilabs.com) and the public app API
(`…/functions/v1/platform-api/v1`), on [e2e](https://e2e.com/docs) with the `@e2e-dev/web` engine.
Kept out of `pnpm -r test`: it runs only when you ask. A second, offline suite drives the
[Platform Harness](../apps/harness) on an iOS simulator ([Mobile](#mobile-the-platform-harness-on-an-ios-simulator)).

## Run

```sh
pnpm --filter @iauti/platform-e2e e2e:install-browser   # once: Chromium headless shell
pnpm --filter @iauti/platform-e2e test:e2e              # whole suite against production
pnpm --filter @iauti/platform-e2e test:e2e --tag api    # one group (public, onboarding, manifest,
                                                        # feedback, settings, api, billing, stripe, agent)
E2E_STRIPE=test E2E_DASHBOARD_URL=… E2E_SUPABASE_URL=… \
  pnpm --filter @iauti/platform-e2e test:e2e --tag stripe   # the test-card round trip, test-mode deployments only
```

**Stripe.** Production bills in Stripe **live** mode, so the test-card Checkout + portal round trip
(`stripe` tag) cannot run against it and is skipped unless `E2E_STRIPE=test`. Set it only with
`E2E_DASHBOARD_URL` / `E2E_SUPABASE_URL` pointing at a deployment whose billing function uses a Stripe
test key, plus `STRIPE_SECRET_KEY` (test mode) for the cleanup. The cleanup refuses any key that is not
`sk_test_` / `rk_test_`. The `billing` tag still runs against production: it reaches Stripe Checkout
and leaves it without paying (an unpaid Checkout Session expires by itself).

`scripts/run.mjs` reads three keys from the environment, or from the macOS keychain when unset, into
the e2e process only. It prints set/missing, never the values:

| Env var                     | Keychain (`security find-generic-password -s … -a <ENV> -w`) | Needed for                     |
| --------------------------- | ------------------------------------------------------------- | ------------------------------ |
| `SUPABASE_SERVICE_ROLE_KEY` | `iauti-platform-service-role`                                 | everything (setup, teardown)   |
| `STRIPE_SECRET_KEY`         | `iauti-platform-stripe-test`                                  | `stripe` tests (test mode only, with `E2E_STRIPE=test`) |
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
- **billing / stripe**: Free usage table; Upgrade reaches Stripe Checkout. With `E2E_STRIPE=test` on a
  test-mode deployment: test card 4242 checkout; Pro via the webhook; Pro keeps screenshots and sniffs
  bytes; cancel in the portal → "Pro until …".
- **agent**: model-driven navigation and an assertion on the billing page.

## Mobile: the Platform Harness on an iOS simulator

`mobile.config.ts` targets [`apps/harness`](../apps/harness) through `@e2e-dev/mobile`
(agent-device). It is offline: it needs no service keys, only a model for the `agent` group.

```sh
pnpm --filter @iauti/platform-harness build:ios                  # build/PlatformHarness.app
pnpm --filter @iauti/platform-e2e test:mobile                    # all groups (installs the .app)
pnpm --filter @iauti/platform-e2e test:mobile --tag feedback     # update, targeting, notices, review,
                                                                 # feedback, threads, dismissal, display, agent
```

`E2E_HARNESS_DEVICE` picks the simulator (its name or UDID). Without it, the run takes a booted
simulator that no other agent-device session holds. `E2E_HARNESS_APP` overrides the `.app` path.

Each test opens a scenario with launch arguments (`-harnessScenario <id> -harnessCase <n>`) and
asserts the testIDs the harness renders. The harness checks each case against the pure
evaluator, so the screen's `verdict` must read PASS. The `display` group sets the simulator's
text size to the largest accessibility size and puts it back to `large` afterwards. Reports go
to `e2e/.e2e/mobile/`.

### On a real iPhone

Build a signed copy (Xcode signs it for team `APPLE_TEAM_ID`, default `8VM589TX92`, and adds the
phone to the profile), then run against the phone **by name** (the engine reads a UDID as a
simulator). Keep the phone unlocked: the XCTest runner stops once it locks.

```sh
pnpm --filter @iauti/platform-harness build:ios --device     # → apps/harness/build/PlatformHarness-device.app
AGENT_DEVICE_IOS_TEAM_ID=8VM589TX92 AGENT_DEVICE_IOS_BUNDLE_ID=com.whisperbrain.agentdevice.runner \
E2E_HARNESS_PHYSICAL=1 E2E_HARNESS_DEVICE="iPhone 17 Pro Max" \
E2E_HARNESS_APP=$PWD/apps/harness/build/PlatformHarness-device.app \
pnpm --filter @iauti/platform-e2e test:mobile
```

`E2E_HARNESS_PHYSICAL=1` waits for each relaunch (the phone returns before the app is up) and
skips the text-size test (agent-device sets it on simulators only). The update gate is modal for
accessibility, so a real iPhone hides what it covers; the gate shows the `verdict` itself.

## Mobile live: the harness against the hosted cloud

`mobile-live.config.ts` runs the harness's Live screen (`-harnessLive 1`) against IAUTI Platform
Cloud. The `platform` service (named `cloud` here: the mobile engine has its own `platform`
fixture) makes a throwaway `e2e-<run>-live` project and passes its public key to the app with
`-harnessLiveKey`. The test checks that a published manifest reaches the phone (required update,
banner), that a re-publish arrives after a refresh, that feedback lands in the project (the
screenshot dropped on Free, stored on Pro) and that a team reply shows up in the app. It needs
`SUPABASE_SERVICE_ROLE_KEY` (keychain). The teardown deletes the project and puts the account back
on Free.

```sh
pnpm --filter @iauti/platform-harness build:ios --device
AGENT_DEVICE_IOS_TEAM_ID=8VM589TX92 AGENT_DEVICE_IOS_BUNDLE_ID=com.whisperbrain.agentdevice.runner \
E2E_HARNESS_PHYSICAL=1 E2E_HARNESS_DEVICE="iPhone 17 Pro Max" \
E2E_HARNESS_APP=$PWD/apps/harness/build/PlatformHarness-device.app \
pnpm --filter @iauti/platform-e2e test:mobile-live
```

The team reply is written straight into `ops.messages`: the dashboard's `reply` function needs a
signed-in member, which the service role is not.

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
