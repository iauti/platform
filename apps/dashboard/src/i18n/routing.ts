import { defineRouting } from 'next-intl/routing';

/**
 * Languages of every page, public and dashboard: English at the root, German under /de.
 * The dashboard's own language preference is in dashboard.ts.
 */
export const routing = defineRouting({
  locales: ['en', 'de'],
  defaultLocale: 'en',
  localePrefix: 'as-needed',
  // A visitor's browser language does not redirect them; the switch in the header does.
  localeDetection: false,
  // The dashboard's switch remembers the choice itself (dashboard.ts), next-intl does not.
  localeCookie: false,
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
