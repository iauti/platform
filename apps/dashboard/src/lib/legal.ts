/**
 * Business facts for the legal pages. IAUTI LABS is the brand; the contracting party and seller is
 * IG Next e.U (owner's decision 2026-12-26), the company behind the live Stripe account.
 * Register facts from the Austrian Firmenbuch (FN 649485a, read 2026-12-26), the phone number from the
 * Stripe account's support phone. `null` = not confirmed yet: the pages show a visible TODO until filled.
 */
export const COMPANY = {
  name: 'IG Next e.U.',
  brand: 'IAUTI LABS',
  owner: 'Ilia Gutu',
  address: 'Vorgartenstraße 120B/18, 1020 Wien, Austria',
  email: 'hello@iautilabs.com',
  phone: '+43 665 65750958',
  register: 'FN 649485a, Handelsgericht Wien',
  legalForm: 'Registered sole proprietorship (eingetragenes Einzelunternehmen)',
  website: 'https://iautilabs.com',
  /** Checked valid in VIES on 2026-12-26. */
  vatId: 'ATU82222514' as string | null,
  /** GISA 38287596, active since 1 May 2025 (gisa.gv.at, read 2026-12-26). */
  trade: 'Dienstleistungen in der automatischen Datenverarbeitung und Informationstechnik (GISA 38287596)',
  tradeAuthority: 'Magistratisches Bezirksamt für den 2. Bezirk, Wien',
} as const;

/** When the legal pages last changed; each page formats it in its language. */
export const LEGAL_UPDATED = new Date('2026-12-30T12:00:00Z');

/** The legal pages, in footer order; labels come from the `Legal.links` messages. */
export const LEGAL_PAGES = [
  { href: '/terms', key: 'terms' },
  { href: '/privacy', key: 'privacy' },
  { href: '/imprint', key: 'imprint' },
  { href: '/dpa', key: 'dpa' },
] as const;
