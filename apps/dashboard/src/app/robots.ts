import type { MetadataRoute } from 'next';
import { PUBLIC_LEGAL_PATHS } from '@/lib/legal';

/** Only the landing page and the legal pages are for search engines; the rest needs a session. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: ['/$', ...PUBLIC_LEGAL_PATHS], disallow: '/' },
    sitemap: 'https://platform.iautilabs.com/sitemap.xml',
  };
}
