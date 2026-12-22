#!/bin/sh
# Build and pack @appops/core and @appops/react-native into <repo>/vendor/appops with a content
# hash in the file name (pnpm caches file: tarballs by path), then point <repo> at them:
# the app's dependency and the workspace override of @appops/core.
#   scripts/vendor-into.sh ~/Projects/WhisperBrain apps/suitcase
set -eu
repo=$(cd "$1" && pwd); app=$2
here=$(cd "$(dirname "$0")/.." && pwd)
dest="$repo/vendor/appops"
mkdir -p "$dest" && rm -f "$dest"/*.tgz
for pkg in js-core react-native; do
  (cd "$here/sdks/$pkg" && npx tsdown >/dev/null && pnpm pack --pack-destination "$dest" >/dev/null)
done
for f in "$dest"/appops-core-*.tgz "$dest"/appops-react-native-*.tgz; do
  hash=$(shasum -a 256 "$f" | cut -c1-8)
  mv "$f" "${f%.tgz}-$hash.tgz"
done
core=$(basename "$dest"/appops-core-*.tgz)
rn=$(basename "$dest"/appops-react-native-*.tgz)
python3 - "$repo" "$app" "$core" "$rn" <<'PY'
import json, re, sys
repo, app, core, rn = sys.argv[1:]
p = f'{repo}/pnpm-workspace.yaml'; s = open(p).read()
s = re.sub(r"'@appops/core': file:vendor/appops/[^\n]+", f"'@appops/core': file:vendor/appops/{core}", s)
open(p, 'w').write(s)
p = f'{repo}/{app}/package.json'; d = json.load(open(p))
depth = '../' * (app.count('/') + 1)
d['dependencies']['@appops/react-native'] = f'file:{depth}vendor/appops/{rn}'
open(p, 'w').write(json.dumps(d, indent=2, ensure_ascii=False) + '\n')
PY
echo "$core $rn"
