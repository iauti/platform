import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Metro marks a dependency optional only when its `require` call sits directly in a `try` block
 * (metro/src/ModuleGraph/worker/collectDependencies.js, isOptionalDependency). A require inside a
 * closure passed to a helper is a hard dependency, and the bundle fails when the app has not
 * installed that optional peer.
 */
const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const OPTIONAL_PEERS = [
  'expo-application',
  'expo-constants',
  'expo-in-app-updates',
  'expo-localization',
  'expo-screen-capture',
  'expo-sensors',
  'expo-store-review',
  'react-native-view-shot',
  'react-native-mmkv',
  '@react-native-async-storage/async-storage',
];

describe('optional peers are safe for Metro', () => {
  const files = readdirSync(SRC).filter((f) => /\.tsx?$/.test(f));
  // Comments may show usage (`import * as X from 'expo-application'`); only code counts.
  const stripComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const sources = files.map((f) => ({ file: f, code: stripComments(readFileSync(SRC + f, 'utf8')) }));

  it('every require sits directly in a try block', () => {
    for (const { file, code } of sources) {
      const calls = [...code.matchAll(/(?<![\w.$])require\(\s*['"]([^'"]+)['"]\s*\)/g)];
      for (const call of calls) {
        const before = code.slice(0, call.index);
        expect(before, `${file}: require('${call[1]}')`).toMatch(/try\s*\{\s*(?:return\s+|(?:const|let|var)?\s*[\w$]+\s*=\s*)?$/);
      }
    }
  });

  it('only optional peers are required, and every one of them is', () => {
    const required = sources.flatMap(({ code }) =>
      [...code.matchAll(/(?<![\w.$])require\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]),
    );
    expect(new Set(required)).toEqual(new Set(OPTIONAL_PEERS));
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      peerDependenciesMeta: Record<string, { optional?: boolean }>;
    };
    for (const name of OPTIONAL_PEERS)
      expect(pkg.peerDependenciesMeta[name]?.optional, name).toBe(true);
  });

  it('no static import of an optional peer', () => {
    for (const { file, code } of sources)
      for (const name of OPTIONAL_PEERS)
        expect(code, `${file} imports ${name}`).not.toMatch(new RegExp(`from\\s+['"]${name}['"]`));
  });

  // A peer whose JavaScript is installed but whose native side is not linked throws while loading,
  // and in a release build Metro turns that into a fatal crash before the catch runs. Each such
  // lookup must check that the native module is registered first. expo-constants loads its native
  // module optionally, so it needs no check; react-native-mmkv is not checked yet (apps that hoist
  // it without linking should pass `storage`).
  it.each([
    ['expo-application', "expoLinked('ExpoApplication')"],
    ['expo-in-app-updates', "expoLinked('ExpoInAppUpdates')"],
    ['expo-localization', "expoLinked('ExpoLocalization')"],
    ['expo-screen-capture', "expoLinked('ExpoScreenCapture')"],
    ['expo-sensors', "expoLinked('ExponentAccelerometer')"],
    ['expo-store-review', "expoLinked('ExpoStoreReview')"],
    ['react-native-view-shot', "nativeLinked('RNViewShot')"],
    ['@react-native-async-storage/async-storage', 'ASYNC_STORAGE_NATIVE.some(nativeLinked)'],
  ])('%s is required only after %s', (peer, guard) => {
    const code = sources.map((s) => s.code).join('\n');
    const at = code.indexOf(`require('${peer}')`);
    expect(at).toBeGreaterThan(-1);
    const fn = code.lastIndexOf('function ', at);
    expect(code.slice(fn, at)).toContain(`if (!${guard}) return undefined;`);
  });
});
