#!/usr/bin/env node
// Native SDKs and install snippets follow the npm version of @iauti/platform (one fixed changeset
// group), so `pnpm run version` bumps them all together. The Swift package and the podspec ship
// from the `v<version>` git tag that the release workflow creates; Android uses VERSION_NAME.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('sdks/js-core/package.json', root), 'utf8'));
const V = String.raw`\d+\.\d+\.\d+`;

/** [file, [pattern, replacement]...]: each pattern must match, so a moved line fails loudly. */
const edits = [
  ['IautiPlatform.podspec', [new RegExp(`(s\\.version\\s+=\\s+')${V}'`), `$1${version}'`]],
  ['sdks/android/gradle.properties', [new RegExp(`^VERSION_NAME=${V}$`, 'm'), `VERSION_NAME=${version}`]],
  ['sdks/android/README.md', [new RegExp(`(com\\.iautilabs\\.platform:\\*:)${V}`, 'g'), `$1${version}`]],
  ['docs/ios.md', [new RegExp(`(from: ")${V}"`, 'g'), `$1${version}"`], [new RegExp(`(:tag => 'v)${V}'`, 'g'), `$1${version}'`]],
  ['docs/android.md', [new RegExp(`(com\\.iautilabs\\.platform:[a-z]+:)${V}`, 'g'), `$1${version}`], [new RegExp(`(version \`)${V}\``), `$1${version}\``]],
  ['apps/dashboard/src/lib/snippets.ts', [new RegExp(`(from: \\\\?")${V}`, 'g'), `$1${version}`], [new RegExp(`(com\\.iautilabs\\.platform:[a-z]+:)${V}`, 'g'), `$1${version}`]],
];

for (const [file, ...rules] of edits) {
  const url = new URL(file, root);
  let text = readFileSync(url, 'utf8');
  for (const [pattern, replacement] of rules) {
    if (!pattern.test(text)) throw new Error(`${file}: no match for ${pattern}`);
    pattern.lastIndex = 0;
    text = text.replace(pattern, replacement);
  }
  writeFileSync(url, text);
}
console.log(`native SDKs and snippets at ${version}`);
