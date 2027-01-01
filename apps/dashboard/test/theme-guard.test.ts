import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The look lives in @iauti/platform-theme. Pages, components and the editor use its semantic names
 * (`text-muted`, `bg-surface`, `border-line`); raw colours or Tailwind's palette here would slip past
 * a change to the theme. (The theme drops Tailwind's palette too, so such classes render nothing.)
 */
const root = fileURLToPath(new URL('../../..', import.meta.url));
const dirs = ['apps/dashboard/src', 'packages/editor/src', 'packages/ui/src'];
const skip = /database\.types\.ts$/;

const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black';
const UTILITY = 'bg|text|border|border-[trblxyse]|ring|ring-offset|outline|divide|fill|stroke|from|via|to|shadow|accent|caret|decoration|placeholder';
const paletteClass = new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${UTILITY})-(?:${PALETTE})(?:-\\d{2,3})?(?:/\\d+)?(?![\\w-])`, 'g');
const hex = /#[0-9a-fA-F]{3,8}\b/g;
const rawColor = /\b(?:rgba?|hsla?|oklch)\(/g;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(tsx?|css)$/.test(name) && !skip.test(path) ? [path] : [];
  });
}

const all = dirs.flatMap((d) => files(join(root, d)));
const hits = (re: RegExp) =>
  all.flatMap((f) => readFileSync(f, 'utf8').split('\n').flatMap((line, i) => [...line.matchAll(re)].map((m) => `${relative(root, f)}:${i + 1}  ${m[0]}`)));

describe('styling goes through the theme', () => {
  it('scans the files', () => expect(all.length).toBeGreaterThan(30));
  it('no Tailwind palette classes (use semantic names: text-muted, bg-surface, border-line, …)', () => expect(hits(paletteClass)).toEqual([]));
  it('no raw hex colours (add a token to packages/theme/src/tokens.ts)', () => expect(hits(hex)).toEqual([]));
  it('no rgb()/hsl()/oklch() colours', () => expect(hits(rawColor)).toEqual([]));
  it('the guard itself catches what it should', () => {
    for (const bad of ['text-gray-500', 'hover:bg-indigo-700', 'bg-white/95', 'focus:ring-red-200', 'text-white', 'border-b-slate-200']) expect(bad.match(paletteClass)).not.toBeNull();
    for (const ok of ['text-muted', 'bg-surface', 'border-line', 'text-danger-fg', 'bg-blue-soft', 'text-blue-text', 'bg-accent', 'accent-accent', 'shadow-focus']) expect(ok.match(paletteClass)).toBeNull();
  });
});
