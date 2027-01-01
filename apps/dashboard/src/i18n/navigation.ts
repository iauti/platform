import { createNavigation } from 'next-intl/navigation';
import { routing, SITE_ORIGIN, type Locale, type PublicPage } from './routing';

const nav = createNavigation(routing);
export const { Link, getPathname, usePathname, useRouter } = nav;

/** next-intl's redirect, declared as a function so TypeScript knows nothing runs after it. */
export function redirect(...args: Parameters<typeof nav.redirect>): never {
  return nav.redirect(...args);
}

/** Absolute URL of a public page in a language. */
export const pageUrl = (locale: Locale, href: PublicPage) => `${SITE_ORIGIN}${getPathname({ locale, href })}`;

/** Metadata `alternates`: canonical plus hreflang for every language, English as x-default. */
export function pageAlternates(locale: Locale, href: PublicPage) {
  const languages: Record<string, string> = Object.fromEntries(routing.locales.map((l) => [l, pageUrl(l, href)]));
  languages['x-default'] = pageUrl(routing.defaultLocale, href);
  return { canonical: pageUrl(locale, href), languages };
}
