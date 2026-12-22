#!/bin/sh
# Build and pack @iauti/platform, @iauti/platform-react-native and @iauti/platform-cloud into
# <repo>/vendor/iauti-platform with a content hash in the file name (pnpm caches file: tarballs by path),
# then point <repo> at them: the app's dependencies (core included) and the workspace override of @iauti/platform
# (so react-native and plugin-cloud share one copy of core).
#   scripts/vendor-into.sh ~/Projects/WhisperBrain apps/suitcase
set -eu
repo=$(cd "$1" && pwd); app=$2
here=$(cd "$(dirname "$0")/.." && pwd)
dest="$repo/vendor/iauti-platform"
mkdir -p "$dest" && rm -f "$dest"/*.tgz
rm -rf "$repo/vendor/appops"  # tarballs from before the rename to IAUTI Platform
for pkg in sdks/js-core sdks/react-native plugins/cloud; do
  (cd "$here/$pkg" && npx tsdown >/dev/null && pnpm pack --pack-destination "$dest" >/dev/null)
done
for f in "$dest"/iauti-platform-*.tgz; do
  hash=$(shasum -a 256 "$f" | cut -c1-8)
  mv "$f" "${f%.tgz}-$hash.tgz"
done
core=$(basename "$dest"/iauti-platform-[0-9]*.tgz)
rn=$(basename "$dest"/iauti-platform-react-native-*.tgz)
cloud=$(basename "$dest"/iauti-platform-cloud-*.tgz)
python3 - "$repo" "$app" "$core" "$rn" "$cloud" <<'PY'
import json, re, sys
repo, app, core, rn, cloud = sys.argv[1:]
p = f'{repo}/pnpm-workspace.yaml'; s = open(p).read()
# Also replaces the override from before the rename to IAUTI Platform.
s = re.sub(r"'@(?:iauti/platform|appops/core)': file:vendor/[^\n]+", f"'@iauti/platform': file:vendor/iauti-platform/{core}", s)
open(p, 'w').write(s)
p = f'{repo}/{app}/package.json'; d = json.load(open(p))
depth = '../' * (app.count('/') + 1)
deps = {k: v for k, v in d['dependencies'].items() if not k.startswith('@appops/')}  # pre-rename names
# plugin-cloud only peers on core: depend on it directly so pnpm does not look for it on npm.
deps['@iauti/platform'] = f'file:{depth}vendor/iauti-platform/{core}'
deps['@iauti/platform-react-native'] = f'file:{depth}vendor/iauti-platform/{rn}'
deps['@iauti/platform-cloud'] = f'file:{depth}vendor/iauti-platform/{cloud}'
d['dependencies'] = dict(sorted(deps.items()))
open(p, 'w').write(json.dumps(d, indent=2, ensure_ascii=False) + '\n')
PY
echo "$core $rn $cloud"
