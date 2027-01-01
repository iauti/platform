import { NextIntlClientProvider } from 'next-intl';
import site from '../../messages/en.json';
import dashboard from '../../messages/dashboard/en';
import siteDe from '../../messages/de.json';
import dashboardDe from '../../messages/dashboard/de';

const MESSAGES = { en: { ...site, ...dashboard }, de: { ...siteDe, ...dashboardDe } };

/** Wraps a component the way the dashboard layout does: locale and messages. */
export function withIntl(node: React.ReactNode, locale: 'en' | 'de' = 'en') {
  return (
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="Europe/Vienna">
      {node}
    </NextIntlClientProvider>
  );
}
