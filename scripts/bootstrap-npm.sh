#!/bin/bash
set -euo pipefail

# First publish + trusted-publishing setup for the six public npm packages, one at a time.
#
# npm trusted publishing (OIDC from .github/workflows/release.yml) can only be configured for a
# package that already exists, so each package's FIRST version is published by hand by the owner
# (security key 2FA), and then trusted. After that every release comes from CI with provenance.
#
#   ./scripts/bootstrap-npm.sh             # publish + trust whatever is still missing
#   ./scripts/bootstrap-npm.sh --dry-run   # only print what would happen
#   ./scripts/bootstrap-npm.sh --only @iauti/platform-sentry
#
# Resumable: every run asks the registry what is already done (version published? trust set?)
# and skips it, so after a failure, or while a new package is still staged, just run it again.
# Stores no token: authentication is your own `npm login --auth-type=web` session.
#
# Needs npm 11 (`npm trust`), and main at the release version (merge the "chore: release
# packages" PR first, so the manifests say 0.1.0, not 0.0.0).

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

REPOSITORY=iauti/platform
WORKFLOW=release.yml
ENVIRONMENT=npm
# Core first: the others depend on it.
PACKAGES=(sdks/js-core sdks/react-native plugins/cloud plugins/sentry plugins/firebase plugins/supabase)

dry_run=false
only=""
while [ $# -gt 0 ]; do
  case "$1" in
  --dry-run | -n) dry_run=true ;;
  --only) only="$2"; shift ;;
  *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
run() {
  printf '  $ %s\n' "$*"
  if [ "$dry_run" = false ]; then "$@"; fi
}
field() { node -p "require('./$1/package.json').$2"; }

npm_major="$(npm --version | cut -d. -f1)"
if [ "$npm_major" -lt 11 ]; then
  echo "error: npm $(npm --version) has no 'npm trust'. Run: npm install --global npm@11" >&2
  exit 1
fi

version="$(field sdks/js-core version)"
if [ "$version" = "0.0.0" ]; then
  echo "error: the manifests are still at 0.0.0. Merge the 'chore: release packages' PR, pull main, run again." >&2
  exit 1
fi
for package in "${PACKAGES[@]}"; do
  if [ "$(field "$package" version)" != "$version" ]; then
    echo "error: $package is not at $version (fixed version group out of step)." >&2
    exit 1
  fi
done
if [ -n "$(git status --porcelain -- "${PACKAGES[@]}")" ]; then
  echo "error: uncommitted changes under the packages; publish only what is on main." >&2
  exit 1
fi

if [ "$dry_run" = false ] && ! npm whoami >/dev/null 2>&1; then
  echo "Not logged in to npm. Run:  npm login --auth-type=web   (then run this script again)" >&2
  exit 1
fi
[ "$dry_run" = false ] && echo "npm user: $(npm whoami)"

packs="$(mktemp -d)"
keeper=""
cleanup() {
  [ -n "$keeper" ] && kill "$keeper" 2>/dev/null || true
  rm -rf "$packs"
}
trap cleanup EXIT

say "Building and packing $version"
pnpm build >/dev/null
for package in "${PACKAGES[@]}"; do
  (cd "$package" && pnpm pack --pack-destination "$packs" >/dev/null)
done
ls "$packs"

# npm only does browser (security key) 2FA when it has a terminal. In a real terminal that is
# plain `npm publish`; from a pipe or an agent, `script` provides one, fed from a FIFO that stays
# open until publish returns.
publish_with_tty() {
  if [ -t 0 ]; then
    npm publish "$1" --access public
  else
    local fifo
    fifo="$packs/stdin"
    rm -f "$fifo"
    mkfifo "$fifo"
    sleep 900 >"$fifo" &
    keeper=$!
    local status=0
    script -q /dev/null npm publish "$1" --access public <"$fifo" || status=$?
    kill "$keeper" 2>/dev/null || true
    keeper=""
    return "$status"
  fi
}

# A new package's first publish is staged: for ~3–5 minutes the registry only shows 0.0.0-stage.
wait_for_package() {
  local name="$1" waited=0
  until npm view "$name" name --prefer-online >/dev/null 2>&1; do
    if [ "$waited" -ge 420 ]; then
      echo "  $name is still not visible on the registry after 7 minutes; run this script again later." >&2
      return 1
    fi
    printf '  waiting for %s to appear on the registry (staged first publish)…\n' "$name"
    sleep 20
    waited=$((waited + 20))
  done
}

trusted() {
  # Match the repository line only: the package name (@iauti/platform) contains the repo name too.
  npm trust list "$1" 2>/dev/null | grep -qE "^[[:space:]]*repository:[[:space:]]*$REPOSITORY[[:space:]]*$"
}

for package in "${PACKAGES[@]}"; do
  name="$(field "$package" name)"
  if [ -n "$only" ] && [ "$only" != "$name" ]; then continue; fi
  tarball="$packs/$(echo "${name#@}" | tr '/' '-')-$version.tgz"
  [ -f "$tarball" ] || { echo "error: $tarball was not packed" >&2; exit 1; }

  say "$name@$version"
  if npm view "$name@$version" version --prefer-online >/dev/null 2>&1; then
    echo "  already published"
  elif npm view "$name" name --prefer-online >/dev/null 2>&1; then
    echo "  the package exists (staged or older version): not publishing again by hand; CI publishes the rest."
  else
    echo "  first publish: confirm with your security key when npm opens the browser."
    if [ "$dry_run" = false ]; then
      read -r -p "  Press Enter to publish $name@$version (Ctrl-C to stop) " _ </dev/tty || true
    fi
    printf '  $ npm publish %s --access public\n' "$(basename "$tarball")"
    if [ "$dry_run" = false ]; then
      publish_with_tty "$tarball"
      wait_for_package "$name"
    fi
  fi

  if [ "$dry_run" = false ] && trusted "$name"; then
    echo "  trusted publishing already set for $REPOSITORY"
    continue
  fi
  run npm trust github "$name" --file "$WORKFLOW" --repository "$REPOSITORY" --environment "$ENVIRONMENT" \
    --allow-publish --allow-stage-publish
  [ "$dry_run" = false ] && npm trust list "$name"
done

say "Done"
cat <<EOF
Check:   npm view @iauti/platform-supabase version   (and npm trust list <pkg> for each)
Then:    run the Release workflow once (gh workflow run release.yml -R $REPOSITORY --ref main)
         to tag $version and create its GitHub Releases; it skips the versions already on npm.
Finally: npm logout   (if this machine should not keep the session)
EOF
