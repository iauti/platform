# Self-hosting the IAUTI Platform server

The server is plain Supabase: SQL migrations, one edge function, one storage bucket. The hosted
IAUTI Platform Cloud runs exactly this; you can run it in any Supabase project, hosted or on your own
machines with [self-hosted Supabase](https://supabase.com/docs/guides/self-hosting/docker).

```
server/
  supabase/migrations/        schemas `ops` (data, dashboard functions) and `ops_api` (app API)
  supabase/functions/platform-api/   the HTTP API apps talk to
  supabase/functions/billing/        plans: Stripe Checkout, Customer Portal, webhook (optional)
  supabase/functions/_shared/        shared wiring + generated copies of packages/{billing,mail,notifications}
  supabase/config.toml        exposed schemas, verify_jwt = false for platform-api and billing
  scripts/bootstrap.sh        install into a project (re-runnable)
  scripts/create-project.sh   add an app, print its public key
apps/dashboard/               the web dashboard (Next.js), points at the same project
```

## Schemas

Everything lives outside `public`, so IAUTI Platform can share a Supabase project with your app without
touching its tables:

- **`ops`**: projects, members, manifests (+ history), installs, reports, messages. RLS on
  every table; team members (Supabase Auth users listed in `ops.members`) read their own
  projects. `anon` has no access to the schema at all.
- **`ops_api`**: the functions the edge function calls (`manifest`, `check_in`,
  `submit_report`, `thread`, `thread_reply`). Executable by `service_role` only.
- **Plans**: `ops.accounts` (one billing account per owner, Free by default) and the limits in
  [architecture](architecture.md#what-is-enforced-where). Running your own instance without billing:
  `alter table ops.accounts alter column plan set default 'studio'; update ops.accounts set plan = 'studio';`
  and skip deploying `billing`. The install cap still applies to that plan: above 100,000 monthly
  active installs per account (after a 7-day grace, or at once above 120%) feedback screenshots
  and cloud push pause, while check-ins, update rules and feedback text keep working. For more,
  raise the numbers in `ops.plan_install_limit` (and `PLANS` in `packages/billing`, which the
  dashboard shows).
- Storage bucket **`appops-attachments`** (private): screenshots under `<project id>/<report id>/`.
  The name predates the rename to IAUTI Platform; buckets cannot be renamed, so it stays.

## Hosted Supabase project

Needs the [Supabase CLI](https://supabase.com/docs/guides/cli), logged in (`supabase login`).

```bash
server/scripts/bootstrap.sh --project-ref <ref>
server/scripts/create-project.sh --slug my-app --name "My App" --project-ref <ref>
# → prints ipk_… : use it in platformCloud({ key, host: 'https://<ref>.supabase.co/functions/v1/platform-api' })
```

`bootstrap.sh` pushes the migrations, deploys `platform-api` without JWT verification (apps send
the project key instead) and runs `supabase config push`, which exposes the `ops` and
`ops_api` schemas.

> Installed before the schemas were renamed (`appops`, `appops_api`)? `supabase db push` applies
> the rename migration; then expose `ops, ops_api` instead (`supabase config push`, or
> `PGRST_DB_SCHEMAS` when self-hosted) and redeploy `platform-api` right away, in that order.

> `config push` sends **all** of `server/supabase/config.toml`, auth settings included. In a
> project you already use for something else, add `ops, ops_api` to *Settings → API →
> Exposed schemas* by hand instead, and skip that step.

## Self-hosted Supabase (Docker)

```bash
server/scripts/bootstrap.sh --db-url postgresql://postgres:<password>@<host>:5432/postgres \
  --functions-url https://supabase.example.com/functions/v1
```

then the two manual steps it prints: add the schemas to `PGRST_DB_SCHEMAS`, copy the function
into `volumes/functions/platform-api` and let it run without JWT verification. Create projects
with `create-project.sh --db-url …`.

## The dashboard

See [apps/dashboard/README.md](../apps/dashboard/README.md): set `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` to your project, deploy anywhere Next.js runs, and set the
project's Auth *Site URL* to the dashboard's URL so magic links land there. A user who signs in
can create projects; to give someone access to an existing project, run
`create-project.sh --slug <slug> --owner their@email` after they signed in once.

## Upgrading

Pull the repo and run `bootstrap.sh` again: it applies new migrations and redeploys the function.
Migrations only add; they never drop your data.

## Platform admins

An admin counts as a member of every project and sees **All projects** (`/admin`): active installs,
installs told to update, reachable installs, feedback and rules per project, plus every dashboard user.
Admins are listed by email in `ops.admins` and apply once that email is confirmed (signing in by
magic link confirms it). Add one with the SQL editor or `psql`:

```sql
insert into ops.admins (email) values ('you@example.com');
```

## Names from before the rename to IAUTI Platform

The product was called AppOps. Installs from then keep working:

- The `appops-api` function runs the same code as `platform-api`; `bootstrap.sh` only deploys
  `platform-api`, so deploy the old name yourself (`supabase functions deploy appops-api
  --use-api --no-verify-jwt`) while apps built against it are in use.
- The API reads `x-platform-key` and still accepts `x-appops-key`.
- New project keys start with `ipk_`; keys made earlier start with `aop_` and stay valid.
- The `appops-attachments` bucket keeps its name (see above).
