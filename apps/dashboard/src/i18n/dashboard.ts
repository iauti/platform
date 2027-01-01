import { routing, type Locale } from './routing';

/**
 * The dashboard's routes are localized like the public pages (/p/x in English, /de/p/x in
 * German). Opening one without a prefix sends the person to the language they picked last (a
 * cookie the language switch sets), else their browser's. Public pages never redirect by
 * language (routing.ts), so search engines see each page at one address.
 */
export const LOCALE_COOKIE = 'iauti_locale';

export function preferredLocale(cookie: string | undefined, acceptLanguage: string | null | undefined): Locale {
  if (cookie && (routing.locales as readonly string[]).includes(cookie)) return cookie as Locale;
  for (const part of (acceptLanguage ?? '').split(',')) {
    const tag = part.split(';')[0]!.trim().toLowerCase().split('-')[0];
    if (tag && (routing.locales as readonly string[]).includes(tag)) return tag as Locale;
  }
  return routing.defaultLocale;
}

/** The message namespaces the dashboard's client components use (sent to the browser). */
export const DASHBOARD_NAMESPACES = ['Language', 'Common', 'Nav', 'Login', 'Projects', 'NewApp', 'Invite', 'Versions', 'Feedback', 'Push', 'Rules', 'Media', 'Billing', 'Settings', 'Admin'] as const;
