# @iauti/platform-theme

The IAUTI Platform dashboard's look, in one place: colours, chart series, radii, type sizes,
shadows and fonts. Light only, derived from iautilabs.com (violet `#6624FF`, blue `#4DA3FF`,
Plus Jakarta Sans).

- **Change the look:** edit [`src/tokens.ts`](src/tokens.ts), then run
  `pnpm --filter @iauti/platform-theme generate`. It rewrites [`theme.css`](theme.css); a test
  fails while the two disagree.
- **CSS:** `@import '@iauti/platform-theme/theme.css';` after `@import 'tailwindcss';`. It
  defines Tailwind 4 theme variables (`--color-accent` → `bg-accent`, `text-accent`, …;
  `--radius-card` → `rounded-card`; `--text-body` → `text-body`) and drops Tailwind's default
  palette, so `gray-*`, `indigo-*` and friends do not exist.
- **JavaScript** (charts, anything that needs a value rather than a class):
  `import { chart, colors } from '@iauti/platform-theme';`

Names say what a value is for (`ink`, `muted`, `line`, `danger-fg`), never what it looks like.
The dashboard's primitives in `apps/dashboard/src/components/ui` are the only place that turns
them into class strings; pages compose those primitives.
