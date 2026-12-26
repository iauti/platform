import type { MetadataRoute } from 'next';
import { getPathname } from '@/i18n/navigation';
import { PUBLIC_PAGES, routing, SITE_ORIGIN } from '@/i18n/routing';

/** Only the public pages, in every language, are for search engines; the rest needs a session. */
export default function robots(): MetadataRoute.Robots {
  const allow = routing.locales.flatMap((locale) =>
    PUBLIC_PAGES.map((href) => {
      const path = getPathname({ locale, href });
      // The landing page only: `$` stops `/` and `/de` from allowing everything under them.
      return href === '/' ? `${path}$` : path;
    }),
  );
  return { rules: { userAgent: '*', allow, disallow: '/' }, sitemap: `${SITE_ORIGIN}/sitemap.xml` };
}
