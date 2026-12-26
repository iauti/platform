import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pageAlternates, pageUrl } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { supabaseServer } from '@/lib/supabase/server';
import { Landing } from './_landing/landing';

type Props = { params: Promise<{ locale: string }> };

const OG_LOCALE = { en: 'en_US', de: 'de_AT' } as const;

const localeOf = async (params: Props['params']) => {
  const { locale } = await params;
  return hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await localeOf(params);
  const t = await getTranslations({ locale, namespace: 'Landing.meta' });
  return {
    title: { absolute: t('title') },
    description: t('description'),
    robots: { index: true, follow: true },
    alternates: pageAlternates(locale, '/'),
    openGraph: {
      type: 'website',
      url: pageUrl(locale, '/'),
      siteName: 'IAUTI Platform',
      locale: OG_LOCALE[locale],
      alternateLocale: routing.locales.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
      title: t('title'),
      description: t('description'),
    },
  };
}

/** The landing page for everyone, in its language; signed in, its buttons open the dashboard. */
export default async function Home({ params }: Props) {
  const locale = await localeOf(params);
  setRequestLocale(locale);
  const { data } = await (await supabaseServer()).auth.getClaims();
  return <Landing signedIn={Boolean(data?.claims)} />;
}
