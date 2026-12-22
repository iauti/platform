import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { colors, themeCss } from '../src/index.ts';

describe('theme', () => {
  it('theme.css matches the tokens (run `pnpm --filter @iauti/platform-theme generate` after editing src/tokens.ts)', () => {
    expect(readFileSync(new URL('../theme.css', import.meta.url), 'utf8')).toBe(themeCss());
  });
  it("drops Tailwind's palette and names colours by purpose", () => {
    const css = themeCss();
    expect(css).toContain('--color-*: initial;');
    expect(css).toContain(`--color-accent: ${colors.accent};`);
    for (const name of Object.keys(colors)) expect(name).not.toMatch(/^(gray|slate|zinc|neutral|indigo|violet|red|amber|emerald|sky)\b/);
  });
});
