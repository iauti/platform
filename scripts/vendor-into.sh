#!/bin/sh
# Build and pack @appops/core, @appops/react-native and @appops/plugin-cloud into
# <repo>/vendor/appops with a content hash in the file name (pnpm caches file: tarballs by path),
# then point <repo> at them: the app's dependencies (core included) and the workspace override of @appops/core
# (so react-native and plugin-cloud share one copy of core).
#   scripts/vendor-into.sh ~/Projects/WhisperBrain apps/suitcase
set -eu
repo=$(cd "$1" && pwd); app=$2
here=$(cd "$(dirname "$0")/.." && pwd)
dest="$repo/vendor/appops"
mkdir -p "$dest" && rm -f "$dest"/*.tgz
for pkg in sdks/js-core sdks/react-native plugins/cloud; do
  (cd "$here/$pkg" && npx tsdown >/dev/null && pnpm pack --pack-destination "$dest" >/dev/null)
done
for f in "$dest"/appops-*.tgz; do
  hash=$(shasum -a 256 "$f" | cut -c1-8)
  mv "$f" "${f%.tgz}-$hash.tgz"
done
core=$(basename "$dest"/appops-core-*.tgz)
rn=$(basename "$dest"/appops-react-native-*.tgz)
cloud=$(basename "$dest"/appops-plugin-cloud-*.tgz)
python3 - "$repo" "$app" "$core" "$rn" "$cloud" <<'PY'
import json, re, sys
repo, app, core, rn, cloud = sys.argv[1:]
p = f'{repo}/pnpm-workspace.yaml'; s = open(p).read()
s = re.sub(r"'@appops/core': file:vendor/appops/[^\n]+", f"'@appops/core': file:vendor/appops/{core}", s)
open(p, 'w').write(s)
p = f'{repo}/{app}/package.json'; d = json.load(open(p))
depth = '../' * (app.count('/') + 1)
deps = d['dependencies']
# plugin-cloud only peers on core: depend on it directly so pnpm does not look for it on npm.
deps['@appops/core'] = f'file:{depth}vendor/appops/{core}'
deps['@appops/react-native'] = f'file:{depth}vendor/appops/{rn}'
deps['@appops/plugin-cloud'] = f'file:{depth}vendor/appops/{cloud}'
d['dependencies'] = dict(sorted(deps.items()))
open(p, 'w').write(json.dumps(d, indent=2, ensure_ascii=False) + '\n')
PY
echo "$core $rn $cloud"
