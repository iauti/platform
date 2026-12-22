# IAUTI Platform dashboard

Next.js 16 app for IAUTI Platform team members: which versions installs run (and exporting the outdated ones
to notify), the feedback inbox with reply threads, the update-rules manifest editor, and project
settings. It talks to Supabase **as the signed-in member** (`@supabase/ssr`, schemas `ops` and `ops_api`), so
row-level security decides what each person sees. It never uses a service-role or secret key.

## Environment

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://vrikczqbetcgztgczzlt.supabase.co` (IAUTI Platform Cloud) or your self-hosted project |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the project's **publishable** key (`sb_publishable_…`) or legacy anon key |

Copy `.env.example` to `.env.local` (gitignored). To get the key:
`supabase projects api-keys --project-ref vrikczqbetcgztgczzlt`.

Supabase Auth must allow the dashboard's callback URL: add `http://localhost:4410/**` (and your
production URL + `/**`) under **Auth → URL Configuration → Redirect URLs**, and set the Site URL to the
production URL.

## Run

```sh
pnpm install
pnpm --filter dashboard dev        # http://localhost:4410
pnpm --filter dashboard typecheck  # tsc (TypeScript 7)
pnpm --filter dashboard test       # vitest: version compare, chart series, CSV, store parsing, wizard
pnpm --filter dashboard build
```

`next build` skips its own type check (`typescript.ignoreBuildErrors`): the workspace pins
TypeScript 7, which has no JS API for Next to drive. Run `typecheck` in CI.

Regenerate the database types after a migration:

```sh
supabase gen types typescript --project-id vrikczqbetcgztgczzlt --schema ops > src/lib/database.types.ts
```

## Pages

| Route | What |
|---|---|
| `/login` | email magic link; `/auth/callback` accepts `?code=` (PKCE) and `?token_hash=&type=` |
| `/new` | "Add an app" wizard: find the app in the App Store (iTunes Search API) or on Google Play (public details page, by package), confirm name, slug and per-platform store ids, pick starting settings, then `create_app` creates the project with its first manifest; ends with the public key and React Native / Swift / Kotlin snippets. Shown after sign-in when you have none |
| `/p/<slug>` | Versions: tiles, daily active by version, `version_breakdown` table, CSV export of reachable installs below latest (`/p/<slug>/export`) |
| `/p/<slug>/feedback` | inbox by status; `/feedback/<id>`: thread, reply (`reply`), status, attachments via signed URLs |
| `/p/<slug>/rules` | live manifest editor, `publish_manifest` with conflict handling, history, public key + SDK snippet |
| `/p/<slug>/billing` | plan of the account that owns the app, usage against it, Upgrade (Stripe Checkout) and Manage billing (Customer Portal) through the `billing` edge function |
| `/p/<slug>/settings` | rename, slug, public key, your email notifications (new feedback, replies), members |

Plans come from `@iauti/platform-billing` (see [docs/architecture.md](../../docs/architecture.md)):
Free limits the history to 30 days (feedback, versions), `/new` explains the one-app limit
(`create_app` enforces it), and every project page warns near or over the monthly-install limit.
Billing actions forward the user's access token to the edge function; the dashboard holds no
Stripe key and no service-role key.

Range (`24h|7d|30d|90d`) and platform (`all|ios|android`) filters live in the URL. "Latest" per
platform is the manifest's `platforms.<p>.latest`, or the newest version seen when it is not set.

## Deploy on Vercel

1. New project → import `iauti/platform`, **Root Directory** `apps/dashboard`. Vercel detects Next.js
   and pnpm from the workspace (install runs at the repo root).
2. Add both `NEXT_PUBLIC_SUPABASE_*` variables for Production and Preview.
3. Deploy, then add `https://<your-domain>/**` to Supabase Auth redirect URLs and set the Site URL.
   For preview deployments add `https://*-<team>.vercel.app/**` too.

The hosted dashboard is https://platform.iautilabs.com (Vercel project `appops-dashboard` in the
personal Hobby team; DNS at Namecheap: a `platform` CNAME to Vercel and a `_vercel` TXT record that
proves the domain). Deploy it with the **Deploy dashboard** GitHub Action (Actions → Run workflow, or
`gh workflow run deploy-dashboard.yml`), which needs the `VERCEL_TOKEN` repository secret. From a
laptop: `npx vercel deploy --prod --scope gugells-projects` at the repo root.
