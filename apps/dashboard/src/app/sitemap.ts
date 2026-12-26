import type { MetadataRoute } from 'next';
import { PUBLIC_LEGAL_PATHS } from '@/lib/legal';

const ORIGIN = 'https://platform.iautilabs.com';

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${ORIGIN}/`, priority: 1 }, ...PUBLIC_LEGAL_PATHS.map((p) => ({ url: `${ORIGIN}${p}`, priority: 0.3 }))];
}
