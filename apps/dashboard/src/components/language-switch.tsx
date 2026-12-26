'use client';
import { useLocale } from 'next-intl';
import { getPathname, usePathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';

/**
 * EN · DE: the same public page in each language; the current one is not a link. A plain `<a>`
 * on purpose: a full load renders `<html lang>` again, which a client navigation keeps.
 */
export function LanguageSwitch({ label, names, className = '' }: { label: string; names: Record<string, string>; className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  return (
    <nav aria-label={label} className={`flex items-center gap-1 text-label font-semibold ${className}`}>
      {routing.locales.map((l) =>
        l === locale ? (
          <span key={l} aria-current="true" title={names[l]} className="rounded-full bg-surface px-2 py-1 text-ink">
            {l.toUpperCase()}
          </span>
        ) : (
          <a key={l} href={getPathname({ href: pathname, locale: l })} hrefLang={l} lang={l} title={names[l]} className="rounded-full px-2 py-1 text-muted hover:text-ink">
            {l.toUpperCase()}
          </a>
        ),
      )}
    </nav>
  );
}
