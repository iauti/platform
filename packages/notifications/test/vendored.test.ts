import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without types
import { rewrite, stale } from '../../../scripts/vendor-server-modules.mjs';

describe('edge function copies (server/supabase/functions/_shared)', () => {
  it('billing, mail, notifications, push and team are current: run `pnpm vendor:server` after changing a package', () => {
    expect(stale()).toEqual([]);
  });
  it('adds .ts to relative imports and maps workspace packages', () => {
    const files = new Set(['a.ts', 'b/index.ts']);
    expect(rewrite(`import { x } from './a';\nexport * from './b';\nimport type { M } from '@iauti/platform-mail';`, files)).toBe(
      `import { x } from './a.ts';\nexport * from './b/index.ts';\nimport type { M } from '../mail/index.ts';`,
    );
    expect(() => rewrite(`import './missing';`, files)).toThrow(/cannot resolve/);
  });
});
