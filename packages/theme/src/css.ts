import type { Tokens } from './tokens';

/**
 * theme.css from the tokens. `--color-*: initial` drops Tailwind's own palette, so `bg-gray-100`
 * or `text-indigo-600` produce nothing: only the semantic names below exist.
 */
export function cssFrom(t: Tokens): string {
  const lines: string[] = [
    '/* Generated from src/tokens.ts by `pnpm --filter @iauti/platform-theme generate`. Do not edit by hand. */',
    '@theme {',
    '  --color-*: initial;',
    ...Object.entries(t.colors).map(([k, v]) => `  --color-${k}: ${v};`),
    ...t.chart.series.map((v, i) => `  --color-chart-${i + 1}: ${v};`),
    `  --color-chart-other: ${t.chart.other};`,
    `  --color-chart-grid: ${t.chart.grid};`,
    '',
    ...Object.entries(t.radii).map(([k, v]) => `  --radius-${k}: ${v};`),
    '',
    ...Object.entries(t.text).flatMap(([k, [size, lh]]) => [`  --text-${k}: ${size};`, `  --text-${k}--line-height: ${lh};`]),
    '',
    ...Object.entries(t.tracking).map(([k, v]) => `  --tracking-${k}: ${v};`),
    '',
    ...Object.entries(t.shadows).map(([k, v]) => `  --shadow-${k}: ${v};`),
    '',
    `  --font-sans: ${t.fonts.sans};`,
    `  --font-mono: ${t.fonts.mono};`,
    '}',
    '',
    ...Object.entries(t.gradients).flatMap(([name, image]) => [`@utility ${name} {`, `  background-image: ${image};`, '}', '']),
    '/* Gradient text: pair with bg-brand-text. */',
    '@utility text-clip {',
    '  -webkit-background-clip: text;',
    '  background-clip: text;',
    '  color: transparent;',
    '}',
    '',
  ];
  return lines.join('\n');
}
