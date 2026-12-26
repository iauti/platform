import { defineRouting } from 'next-intl/routing';

/**
 * Languages of the public pages (landing and legal): English at the root, German under /de.
 * The dashboard itself is English and lives outside the `[locale]` segment.
 */
export const routing = defineRouting({
  locales: ['en', 'de'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
  // A visitor's browser language does not redirect them; the switch in the header does.
  localeDetection: false,
});

export type Locale = (typeof routing.locales)[number];

export const SITE_ORIGIN = 'https://platform.iautilabs.com';

/** Public pages, without the language prefix. The proxy hands these to next-intl. */
export const PUBLIC_PAGES = ['/', '/terms', '/privacy', '/imprint', '/dpa'] as const;
export type PublicPage = (typeof PUBLIC_PAGES)[number];

/** `/de/terms` → `/terms`; null when the path is not a public page in any language. */
export function publicPageOf(path: string): PublicPage | null {
  const bare = path.replace(/^\/(en|de)(?=\/|$)/, '') || '/';
  return (PUBLIC_PAGES as readonly string[]).includes(bare) ? (bare as PublicPage) : null;
}
