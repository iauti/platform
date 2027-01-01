/**
 * Every colour, radius, size and font of the IAUTI Platform dashboard: the one place to change
 * the look. After an edit run `pnpm --filter @iauti/platform-theme generate`, which rewrites
 * theme.css (a test fails while it is stale). Names are semantic: they say what a colour is for,
 * never what it looks like, so pages keep working when a value changes.
 *
 * Light only, derived from iautilabs.com: violet #6624FF, blue #4DA3FF, Plus Jakarta Sans.
 */

/** Tailwind classes: `bg-<name>`, `text-<name>`, `border-<name>`. */
export const colors = {
  // Brand
  accent: '#6624FF',
  'accent-hover': '#5A1FE0',
  /** Accent as text or links on white: a touch darker than the fill for contrast. */
  'accent-text': '#5A1FE0',
  'accent-text-hover': '#3F10A8',
  'accent-soft': '#F1EBFF',
  /** Selected row, a hovered accent-soft surface. */
  'accent-wash': '#F7F3FF',
  /** Dashed "add" outlines. */
  'accent-line': '#B9A3FF',
  'on-accent': '#FFFFFF',
  'focus-halo': '#EDE4FF',
  /** The site's blue: second chart series, info states. */
  secondary: '#4DA3FF',
  'secondary-text': '#1F6FD1',
  'secondary-soft': '#E8F3FF',
  /** The sign-in wash and headline only. */
  'gradient-from': '#6624FF',
  'gradient-to': '#4DA3FF',
  /** The cursor in the IAUTI LABS logo (as on iautilabs.com). */
  'logo-pointer': '#ADADAD',

  // Text
  ink: '#0E0E14',
  'body-2': '#3B3B48',
  muted: '#5A6478',
  /** Placeholders and the quietest hints. */
  faint: '#8A90A3',

  // Surfaces and lines
  ground: '#F6F6FA',
  surface: '#FFFFFF',
  /** Toolbars and the quiet strip above a list. */
  'surface-2': '#FAFAFC',
  /** Segmented-control tracks, share-bar tracks, neutral chips. */
  track: '#F1F1F6',
  line: '#E6E6EE',
  'line-strong': '#D9D9E3',
  /** Between table rows. */
  divider: '#F0F0F5',
  /** Code blocks. */
  'code-bg': '#0E0E14',
  'code-fg': '#E6E6EE',

  // Status
  'success-fg': '#0B7A67',
  'success-bg': '#E3F6F1',
  'success-dot': '#0FA88E',
  'warn-fg': '#8A5A00',
  'warn-bg': '#FFF4DC',
  'warn-dot': '#E0A100',
  'danger-fg': '#B8204B',
  'danger-bg': '#FFE7EE',
  'danger-dot': '#FF3366',
  'danger-line': '#F5C2D0',
  /** An input with an error. */
  'danger-field': '#E5728F',
} as const;

/** Chart series, newest version first. The first three are the brand set; the rest derive from it. */
export const chart = {
  series: ['#6624FF', '#4DA3FF', '#A98BFF', '#93C6FF', '#3F10A8', '#1F6FD1'],
  /** Everything beyond the kept series ("3 other"). */
  other: '#C9CCD8',
  grid: '#E6E6EE',
  cursor: '#0E0E14',
} as const;

/** Syntax colours on the dark code block (code-bg), each at least 7:1 against it. Used by Shiki. */
export const syntax = {
  text: '#E6E6EE',
  comment: '#A0A0B6',
  keyword: '#C4A8FF',
  string: '#86E5B8',
  number: '#F7BF85',
  function: '#8CC2FF',
  type: '#FFD98A',
  tag: '#FF9EBD',
  punctuation: '#B4B4C8',
} as const;

/** Syntax colours on light code blocks (ground): JSON previews. Each at least 4.5:1 against it. */
export const syntaxLight = {
  text: '#2A2D3A',
  key: '#5B1FE0',
  string: '#0B7A67',
  number: '#A14E00',
  literal: '#B8204B',
  punctuation: '#5F6478',
} as const;

/** Tailwind `rounded-<name>`. Buttons, pills and segmented controls use `rounded-full`. */
export const radii = {
  card: '16px',
  field: '12px',
  /** Toolbar buttons, code, small tiles. */
  control: '8px',
} as const;

/** Tailwind `text-<name>`, with line height. */
export const text = {
  display: ['52px', '1.08'],
  title: ['30px', '1.15'],
  subtitle: ['20px', '1.3'],
  heading: ['17px', '1.35'],
  body: ['15px', '1.6'],
  control: ['14px', '1.4'],
  label: ['13px', '1.45'],
  meta: ['12px', '1.4'],
} as const;

/** Tailwind `tracking-<name>`: headings are tight, eyebrow labels open. */
export const tracking = {
  display: '-0.03em',
  title: '-0.02em',
  eyebrow: '0.06em',
} as const;

/** Tailwind `shadow-<name>`. No glow: focus is a 2 px accent edge plus a 4 px halo. */
export const shadows = {
  focus: `0 0 0 1px ${colors.accent}, 0 0 0 5px ${colors['focus-halo']}`,
  'focus-danger': `0 0 0 1px ${colors['danger-field']}, 0 0 0 5px ${colors['danger-bg']}`,
  thumb: '0 1px 2px rgba(14, 14, 20, 0.08)',
  menu: '0 12px 32px rgba(14, 14, 20, 0.12), 0 2px 6px rgba(14, 14, 20, 0.06)',
  /** The selected row of a list: an accent bar on the left. */
  'selected-row': `inset 3px 0 0 ${colors.accent}`,
} as const;

/**
 * Plus Jakarta Sans, self-hosted from @fontsource-variable/plus-jakarta-sans (the app imports its
 * CSS, so builds need no network); the rest is the fallback while it loads.
 */
export const fonts = {
  sans: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
} as const;

/**
 * Brand gradients, as Tailwind utilities (`bg-brand-wash`, …). Only for the sign-in page;
 * everything else is flat.
 */
export const gradients = {
  'bg-brand-wash': [
    'radial-gradient(ellipse 90% 70% at 20% 0%, color-mix(in srgb, var(--color-gradient-from) 16%, transparent) 0%, transparent 70%)',
    'radial-gradient(ellipse 70% 60% at 100% 100%, color-mix(in srgb, var(--color-gradient-to) 18%, transparent) 0%, transparent 70%)',
  ].join(', '),
  'bg-brand-text': 'linear-gradient(90deg, var(--color-gradient-from) 0%, var(--color-gradient-to) 100%)',
} as const;

export const tokens = { colors, chart, radii, text, tracking, shadows, fonts, gradients } as const;
export type Tokens = typeof tokens;
