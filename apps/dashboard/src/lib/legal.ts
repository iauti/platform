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
  vatId: null as string | null,
  trade: null as string | null,
  tradeAuthority: null as string | null,
} as const;

export const LEGAL_UPDATED = '26 December 2026';

export const LEGAL_LINKS = [
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/imprint', label: 'Imprint' },
] as const;

/** Paths the proxy serves without a session. */
export const PUBLIC_LEGAL_PATHS: readonly string[] = LEGAL_LINKS.map((l) => l.href);
