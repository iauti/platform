/**
 * Every class string the dashboard's look is made of. Pages and forms use the components in this
 * folder (or these recipes for an element a component cannot wrap, like a Next <Link>); the
 * values behind the names live in @iauti/platform-theme.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const buttonBase =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full border font-semibold outline-none focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50';
const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'border-transparent bg-accent text-on-accent hover:bg-accent-hover',
  secondary: 'border-line-strong bg-surface text-ink hover:bg-ground',
  ghost: 'border-transparent bg-transparent text-muted hover:bg-track hover:text-ink',
  danger: 'border-danger-line bg-surface text-danger-fg hover:bg-danger-bg',
};
const buttonSizes: Record<ButtonSize, string> = {
  sm: 'px-3.5 py-1.5 text-label',
  md: 'px-5 py-2.5 text-control',
  lg: 'px-6 py-3 text-body',
};

export const buttonClass = (variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') =>
  `${buttonBase} ${buttonVariants[variant]} ${buttonSizes[size]} ${extra}`.trim();

/** A link in running text or a quiet text action. */
export const textLink = 'font-semibold text-accent-text hover:text-accent-text-hover underline-offset-2 hover:underline outline-none focus-visible:rounded-control focus-visible:shadow-focus';
/** A quiet inline action ("View", "Clear", "✕"). */
export const quietAction = 'rounded-control px-1.5 py-0.5 text-label font-semibold text-muted hover:bg-track hover:text-ink outline-none focus-visible:shadow-focus disabled:opacity-30';
/** The same, for removing or destroying. */
export const dangerAction = 'rounded-control px-1.5 py-0.5 text-label font-semibold text-danger-fg hover:bg-danger-bg outline-none focus-visible:shadow-focus';

export type FieldSize = 'sm' | 'md';
const fieldBase =
  'w-full min-w-0 rounded-field border border-line-strong bg-surface font-medium text-ink outline-none placeholder:font-normal placeholder:text-faint focus:border-accent focus:shadow-focus aria-[invalid=true]:border-danger-field aria-[invalid=true]:focus:shadow-focus-danger disabled:bg-ground disabled:text-muted';
const fieldSizes: Record<FieldSize, string> = {
  sm: 'px-3 py-1.5 text-control',
  md: 'px-3.5 py-2.5 text-body',
};
export const fieldClass = (size: FieldSize = 'md', extra = '') => `${fieldBase} ${fieldSizes[size]} ${extra}`.trim();
/** A box that holds an input plus more (chips, an icon, a button) and shows focus for all of it. */
export const fieldShell = 'rounded-field border border-line-strong bg-surface focus-within:border-accent focus-within:shadow-focus';

export const labelClass = 'block text-label font-semibold text-ink';
export const hintClass = 'block text-label text-muted';
export const errorClass = 'block text-label font-medium text-danger-fg';
export const successClass = 'block text-label font-medium text-success-fg';
/** Small upper-case section label inside a card ("Versions", "Applies when"). */
export const eyebrow = 'text-meta font-bold uppercase tracking-eyebrow text-muted';
export const checkbox = 'size-4 shrink-0 cursor-pointer accent-accent';

export const cardClass = 'rounded-card border border-line bg-surface';
/** A bordered box inside a card: an open rule, a review moment, a platform. */
export const panelClass = 'rounded-field border border-line bg-surface';
/** A quiet grey box inside a card: a condition row, a preview. */
export const insetClass = 'rounded-field bg-ground';

export const codeInline = 'rounded-control border border-line bg-ground px-2 py-1 font-mono text-meta text-body-2';
export const codeBlock = {
  dark: 'overflow-x-auto rounded-field bg-code-bg p-4 font-mono text-meta leading-5 text-code-fg',
  light: 'overflow-x-auto rounded-field border border-line bg-ground p-4 font-mono text-meta leading-5 text-body-2',
} as const;

export type Tone = 'neutral' | 'accent' | 'success' | 'warn' | 'danger' | 'info';
export const toneClass: Record<Tone, string> = {
  neutral: 'bg-track text-body-2',
  accent: 'bg-accent-soft text-accent-text',
  success: 'bg-success-bg text-success-fg',
  warn: 'bg-warn-bg text-warn-fg',
  danger: 'bg-danger-bg text-danger-fg',
  info: 'bg-secondary-soft text-secondary-text',
};
export const toneDot: Record<Tone, string> = {
  neutral: 'bg-faint',
  accent: 'bg-accent',
  success: 'bg-success-dot',
  warn: 'bg-warn-dot',
  danger: 'bg-danger-dot',
  info: 'bg-secondary',
};
export const toneText: Record<Tone, string> = {
  neutral: 'text-ink',
  accent: 'text-accent-text',
  success: 'text-success-fg',
  warn: 'text-warn-fg',
  danger: 'text-danger-fg',
  info: 'text-secondary-text',
};

/** Segmented control: a rounded track of options. `track` inside cards, `plain` on the page ground. */
export const segmented = {
  track: { group: 'inline-flex rounded-full border border-line bg-track p-1', on: 'bg-surface text-accent-text shadow-thumb', off: 'text-muted hover:text-ink' },
  plain: { group: 'inline-flex rounded-full border border-line bg-surface p-1', on: 'bg-accent-soft text-accent-text', off: 'text-muted hover:text-ink' },
  option: 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-label font-semibold outline-none focus-visible:shadow-focus',
} as const;

/** Pill tabs (languages, editor sections): the chosen one is solid ink. */
export const pillTab = (active: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-label outline-none focus-visible:shadow-focus ${
    active ? 'border-ink bg-ink font-bold text-on-accent' : 'border-line bg-surface font-semibold text-body-2 hover:border-line-strong hover:text-ink'
  }`;

export const table = {
  wrap: 'overflow-x-auto',
  table: 'w-full border-collapse text-left text-control',
  headRow: 'text-meta uppercase tracking-eyebrow text-muted',
  th: 'whitespace-nowrap border-b border-line px-3 py-3.5 font-bold first:pl-6 last:pr-6',
  body: '[&_td]:border-b [&_td]:border-divider [&_td]:px-3 [&_td]:py-3.5 [&_td:first-child]:pl-6 [&_td:last-child]:pr-6 [&_tr:last-child_td]:border-b-0',
  /** A row that reacts to the pointer (it links somewhere). */
  rowHover: 'hover:bg-surface-2',
} as const;
