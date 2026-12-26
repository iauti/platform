import { createNavigation } from 'next-intl/navigation';
import { routing, SITE_ORIGIN, type Locale, type PublicPage } from './routing';

export const { Link, getPathname, usePathname } = createNavigation(routing);

/** Absolute URL of a public page in a language. */
export const pageUrl = (locale: Locale, href: PublicPage) => `${SITE_ORIGIN}${getPathname({ locale, href })}`;

/** Metadata `alternates`: canonical plus hreflang for every language, English as x-default. */
export function pageAlternates(locale: Locale, href: PublicPage) {
  const languages: Record<string, string> = Object.fromEntries(routing.locales.map((l) => [l, pageUrl(l, href)]));
  languages['x-default'] = pageUrl(routing.defaultLocale, href);
  return { canonical: pageUrl(locale, href), languages };
}
