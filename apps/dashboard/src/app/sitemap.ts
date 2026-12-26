import type { MetadataRoute } from 'next';
import { pageAlternates, pageUrl } from '@/i18n/navigation';
import { PUBLIC_PAGES, routing } from '@/i18n/routing';

/** Every public page in every language, each listing its translations. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.flatMap((href) =>
    routing.locales.map((locale) => ({
      url: pageUrl(locale, href),
      priority: href === '/' ? 1 : 0.3,
      alternates: { languages: pageAlternates(locale, href).languages },
    })),
  );
}
