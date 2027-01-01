import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

/** Every page takes its language from the URL (app/[locale]): English at the root, German under /de. */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const [site, dashboard] = await Promise.all([
    import(`../../messages/${locale}.json`),
    import(`../../messages/dashboard/${locale}.ts`),
  ]);
  return {
    locale,
    messages: { ...site.default, ...dashboard.default },
    timeZone: 'Europe/Vienna',
  };
});
