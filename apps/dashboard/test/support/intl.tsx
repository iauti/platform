import { IntlUiText } from '../../src/components/ui-text';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import site from '../../messages/en';
import dashboard from '../../messages/en';
import siteDe from '../../messages/de';
import dashboardDe from '../../messages/de';

const MESSAGES = { en: { ...site, ...dashboard }, de: { ...siteDe, ...dashboardDe } };

/** Wraps a component the way the dashboard layout does: locale and messages. */
export function withIntl(node: React.ReactNode, locale: 'en' | 'de' = 'en') {
  return (
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale] as unknown as AbstractIntlMessages} timeZone="Europe/Vienna">
      <IntlUiText>{node}</IntlUiText>
    </NextIntlClientProvider>
  );
}
