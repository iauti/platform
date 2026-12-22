#!/usr/bin/env bash
# Create an IAUTI Platform project (one per app) and print its public key for platformCloud({ key }).
#
#   server/scripts/create-project.sh --slug suitcase --name Suitcase [--owner you@example.com] \
#       (--project-ref <ref> | --db-url <postgres url>)
#
# --owner adds an existing dashboard user (they signed in once) as owner. Without it the project
# has no members yet; add one later with the same script and --owner.
set -euo pipefail
cd "$(dirname "$0")/.."

SLUG="" NAME="" OWNER="" REF="" DB_URL=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --slug) SLUG="$2"; shift 2 ;;
    --name) NAME="$2"; shift 2 ;;
    --owner) OWNER="$2"; shift 2 ;;
    --project-ref) REF="$2"; shift 2 ;;
    --db-url) DB_URL="$2"; shift 2 ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "unknown option $1" >&2; exit 1 ;;
  esac
done
[[ -n "$SLUG" ]] || { echo "--slug is required" >&2; exit 1; }
[[ "$SLUG" =~ ^[a-z0-9][a-z0-9-]{1,62}$ ]] || { echo "slug: lowercase letters, digits and dashes" >&2; exit 1; }
NAME="${NAME:-$SLUG}"
q() { printf "%s" "$1" | sed "s/'/''/g"; }

SQL="
with p as (
  insert into ops.projects (slug, name) values ('$(q "$SLUG")', '$(q "$NAME")')
  on conflict (slug) do update set name = excluded.name
  returning id, public_key
), m as (
  insert into ops.manifests (project_id, manifest)
  select id, jsonb_build_object('schemaVersion', 1, 'app', '$(q "$SLUG")', 'manifestVersion', 1, 'platforms', '{}'::jsonb) from p
  on conflict (project_id) do nothing
), o as (
  insert into ops.members (project_id, user_id, role)
  select p.id, u.id, 'owner' from p join auth.users u on lower(u.email) = lower('$(q "$OWNER")')
  on conflict do nothing
  returning user_id
)
select p.public_key, (select count(*) from o) as owners_added from p;"

if [[ -n "$DB_URL" ]]; then
  command -v psql >/dev/null || { echo "psql is required with --db-url" >&2; exit 1; }
  psql "$DB_URL" -v ON_ERROR_STOP=1 -At -F ' ' -c "$SQL"
elif [[ -n "$REF" ]]; then
  supabase link --project-ref "$REF" >/dev/null
  supabase db query --linked "$SQL" 2>/dev/null || {
    echo "Your Supabase CLI has no 'db query'; run this SQL in the dashboard's SQL editor instead:" >&2
    echo "$SQL"
    exit 1
  }
else
  echo "Pass --project-ref <ref> or --db-url <postgres url>." >&2
  exit 1
fi
[[ -z "$OWNER" ]] || echo "(owners_added is 0 when $OWNER has not signed in to the dashboard yet)"
