import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pageAlternates } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { ImprintDe } from '@/legal/imprint.de';
import { ImprintEn } from '@/legal/imprint.en';

type Props = { params: Promise<{ locale: string }> };

const localeOf = async (params: Props['params']) => {
  const { locale } = await params;
  return hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await localeOf(params);
  const t = await getTranslations({ locale, namespace: 'Legal' });
  return { title: t('titles.imprint'), robots: { index: true }, alternates: pageAlternates(locale, '/imprint') };
}

export default async function Page({ params }: Props) {
  const locale = await localeOf(params);
  setRequestLocale(locale);
  return locale === 'de' ? <ImprintDe /> : <ImprintEn />;
}
