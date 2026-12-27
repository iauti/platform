/**
 * Apps bundle this package from `src` (the `react-native` export), so Metro compiles it with the
 * app's Babel preset, not tsc. 0.3.0 shipped a `declare` class field that preset rejects
 * ("The 'declare' modifier is only allowed when 'allowDeclareFields' …"): every app failed to
 * bundle. Compile each source file the way Metro does.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformSync } from '@babel/core';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(SRC).filter((f) => /\.tsx?$/.test(f));

describe('sources compile with the app Babel preset (Metro)', () => {
  it.each(files)('%s', (file) => {
    const result = transformSync(readFileSync(SRC + file, 'utf8'), {
      filename: SRC + file,
      babelrc: false,
      configFile: false,
      presets: [['babel-preset-expo', {}]],
      caller: { name: 'metro', bundler: 'metro', platform: 'ios' } as never,
    });
    expect(result?.code).toBeTruthy();
  });
});
