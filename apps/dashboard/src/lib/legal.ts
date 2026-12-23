/**
 * Business facts for the legal pages, from the published imprint at https://iautilabs.com/en/imprint
 * (read 2026-12-23), confirmed by the owner
 * on 2026-12-23 as the seller of IAUTI Platform Pro. `null` = not published there: the pages show a visible TODO until it is filled.
 */
export const COMPANY = {
  name: 'IAUTI-LABS SRL',
  representedBy: 'Ilia Gutu',
  address: 'str. Studenților 19/1, ap. 67, Mun. Chișinău, Republic of Moldova',
  email: 'hello@iautilabs.com',
  idno: '1022600011641',
  website: 'https://iautilabs.com',
  /** Not on the imprint (the homepage lists +43 665 65750958 as a contact number). */
  phone: null as string | null,
  vatId: null as string | null,
  register: 'State Register of Legal Entities of the Republic of Moldova (Public Services Agency)',
} as const;

export const LEGAL_UPDATED = '23 December 2026';

export const LEGAL_LINKS = [
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/imprint', label: 'Imprint' },
] as const;

/** Paths the proxy serves without a session. */
export const PUBLIC_LEGAL_PATHS: readonly string[] = LEGAL_LINKS.map((l) => l.href);
