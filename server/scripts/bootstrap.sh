#!/usr/bin/env bash
# Install the IAUTI Platform server into a Supabase project you own (hosted or self-hosted).
#
#   server/scripts/bootstrap.sh --project-ref <ref>          # hosted Supabase project
#   server/scripts/bootstrap.sh --db-url <postgres url> \    # self-hosted Supabase (docker)
#       --functions-url <https://your-supabase/functions/v1>
#
# What it does, in order (re-running is safe):
#   1. applies server/supabase/migrations (schemas `ops` and `ops_api`, the attachments bucket)
#   2. deploys the `platform-api` edge function without JWT checks (apps send x-platform-key instead)
#   3. exposes the two schemas to the REST API (hosted: `supabase config push`; self-hosted: prints
#      the PGRST_DB_SCHEMAS line to put in your docker .env)
# Then create your first project with server/scripts/create-project.sh.
set -euo pipefail
cd "$(dirname "$0")/.."

REF="" DB_URL="" FUNCTIONS_URL=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --project-ref) REF="$2"; shift 2 ;;
    --db-url) DB_URL="$2"; shift 2 ;;
    --functions-url) FUNCTIONS_URL="$2"; shift 2 ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "unknown option $1" >&2; exit 1 ;;
  esac
done
command -v supabase >/dev/null || { echo "Install the Supabase CLI first: https://supabase.com/docs/guides/cli" >&2; exit 1; }

if [[ -n "$REF" ]]; then
  echo "→ linking $REF"
  supabase link --project-ref "$REF"
  echo "→ applying migrations"
  supabase db push --yes
  echo "→ deploying platform-api"
  supabase functions deploy platform-api --use-api --no-verify-jwt
  echo "→ exposing schemas ops, ops_api"
  supabase config push --yes >/dev/null
  API="https://$REF.supabase.co/functions/v1/platform-api"
elif [[ -n "$DB_URL" ]]; then
  echo "→ applying migrations to $DB_URL"
  supabase db push --db-url "$DB_URL" --yes
  cat <<MSG

Self-hosted Supabase needs two manual steps:
  1. In your docker/.env:   PGRST_DB_SCHEMAS=public,storage,graphql_public,ops,ops_api
     then: docker compose up -d rest
  2. Copy server/supabase/functions/platform-api into volumes/functions/ and set in .env:
     FUNCTIONS_VERIFY_JWT=false   (or keep it true and put platform-api behind your gateway without JWT)
     then: docker compose up -d functions
MSG
  API="${FUNCTIONS_URL%/}/platform-api"
else
  echo "Pass --project-ref <ref> or --db-url <postgres url>. See --help." >&2
  exit 1
fi

echo
echo "IAUTI Platform API: $API"
echo "Next: server/scripts/create-project.sh --slug my-app --name 'My App' --owner you@example.com ${REF:+--project-ref $REF}${DB_URL:+--db-url <url>}"
