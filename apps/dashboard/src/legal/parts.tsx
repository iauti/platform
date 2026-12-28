import { getFormatter, getTranslations } from 'next-intl/server';
import { getPathname } from '@/i18n/navigation';
import type { PublicPage } from '@/i18n/routing';
import { FOUNDING_LOCK_UNTIL, PRICES } from '@/lib/landing';
import { LEGAL_UPDATED } from '@/lib/legal';

/** "Last updated 26 December 2026." in the page's language. */
export async function Updated() {
  const t = await getTranslations('Legal');
  return <p>{t('updated', { date: LEGAL_UPDATED })}</p>;
}

/** On translated legal pages: the English version is the binding one. */
export async function TranslationNote({ page }: { page: PublicPage }) {
  const t = await getTranslations('Legal');
  return (
    <p className="rounded-[12px] border border-line bg-surface px-4 py-3 text-label text-muted">
      {t.rich('translationNote', {
        link: (chunks) => (
          // A full load, so `<html lang>` follows the language (see LanguageSwitch).
          <a href={getPathname({ href: page, locale: 'en' })} hrefLang="en">
            {chunks}
          </a>
        ),
      })}
    </p>
  );
}

/** Plan prices as currency in the page's language: "€19" in English, "19 €" in German. */
export async function planPrices() {
  const format = await getFormatter();
  const eur = (amount: number) => format.number(amount, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const plan = (p: { month: number; year: number }) => ({ monthly: eur(p.month), yearly: eur(p.year) });
  return { free: eur(0), indie: plan(PRICES.indie), pro: plan(PRICES.pro), studio: plan(PRICES.studio), studioExtra: eur(PRICES.studioExtra) };
}

/** The founding price lock's last day, as a date in the page's language. */
export async function foundingLockDate() {
  const format = await getFormatter();
  return format.dateTime(new Date(`${FOUNDING_LOCK_UNTIL}T12:00:00Z`), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
