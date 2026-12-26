import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale } from 'next-intl/server';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'IAUTI Platform', template: '%s · IAUTI Platform' },
  description: 'Versions in use, update rules and feedback for your apps.',
  robots: { index: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The page's language for public pages (app/[locale]); English for the dashboard.
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <body className="bg-ground font-sans text-body text-ink">
        {/* Shared links (legal footer) are next-intl Links, also on dashboard pages; no messages ship. */}
        <NextIntlClientProvider locale={locale} messages={{}}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
