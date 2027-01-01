'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { getPathname, usePathname } from '@/i18n/navigation';
import { LOCALE_COOKIE } from '@/i18n/dashboard';
import { routing } from '@/i18n/routing';

/**
 * EN · DE in the dashboard: the same page in the other language (/p/x ↔ /de/p/x), remembered
 * for the next visit without a prefix. A full load, so `<html lang>` follows. Signed in, the
 * choice is also saved with the account (/auth/locale), so mail goes out in it.
 */
export function DashboardLanguage({ className = '' }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations('Language');
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const remember = (l: string) => {
    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax; secure`;
    // keepalive: it finishes while the page loads in the other language.
    void fetch('/auth/locale', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locale: l }) }).catch(() => undefined);
  };
  return (
    <nav aria-label={t('label')} className={`flex items-center gap-1 text-label font-semibold ${className}`}>
      {routing.locales.map((l) =>
        l === locale ? (
          <span key={l} aria-current="true" title={t(l)} className="rounded-full bg-ground px-2 py-1 text-ink">{l.toUpperCase()}</span>
        ) : (
          <a key={l} href={`${getPathname({ href: pathname, locale: l })}${query ? `?${query}` : ''}`} hrefLang={l} lang={l} title={t(l)} onClick={() => remember(l)} className="rounded-full px-2 py-1 text-muted hover:text-ink">
            {l.toUpperCase()}
          </a>
        ),
      )}
    </nav>
  );
}
