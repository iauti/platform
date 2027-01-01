import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale } from 'next-intl/server';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'IAUTI Platform', template: '%s · IAUTI Platform' },
  description: 'Versions in use, update rules and feedback for your apps.',
  robots: { index: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The page's language, from the URL (app/[locale]); the default for routes outside it.
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body className="bg-ground font-sans text-body text-ink">
        {/* No messages here: the dashboard's layout (app/[locale]/(app)) sends its own. */}
        <NextIntlClientProvider locale={locale} messages={{}}>
          {children}
        </NextIntlClientProvider>
        {/* Cookieless page-view counts (privacy §1); only reports on Vercel deployments. */}
        <Analytics />
      </body>
    </html>
  );
}
