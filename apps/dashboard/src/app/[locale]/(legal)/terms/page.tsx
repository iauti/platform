import type { Metadata } from 'next';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pageAlternates } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { TermsDe } from '@/legal/terms.de';
import { TermsEn } from '@/legal/terms.en';

type Props = { params: Promise<{ locale: string }> };

const localeOf = async (params: Props['params']) => {
  const { locale } = await params;
  return hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await localeOf(params);
  const t = await getTranslations({ locale, namespace: 'Legal' });
  return { title: t('titles.terms'), robots: { index: true }, alternates: pageAlternates(locale, '/terms') };
}

export default async function Page({ params }: Props) {
  const locale = await localeOf(params);
  setRequestLocale(locale);
  return locale === 'de' ? <TermsDe /> : <TermsEn />;
}
