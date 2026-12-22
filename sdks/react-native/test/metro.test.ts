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
  'expo-localization',
  'expo-sensors',
  'expo-store-review',
  'react-native-view-shot',
  'react-native-mmkv',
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
});
