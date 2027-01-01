import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { IntlUiText } from '@/components/ui-text';
import { DASHBOARD_NAMESPACES } from '@/i18n/dashboard';

/** The signed-in dashboard: its client components get the dashboard's messages. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [locale, all] = await Promise.all([getLocale(), getMessages()]);
  const messages = Object.fromEntries(DASHBOARD_NAMESPACES.map((n) => [n, all[n]]));
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <IntlUiText>{children}</IntlUiText>
    </NextIntlClientProvider>
  );
}
