// Numbers and dates in the dashboard's language. Pass the locale (useLocale() in client
// components, getLocale() on the server); English when left out.

export const num = (n: number, locale = 'en') => new Intl.NumberFormat(locale).format(n);
export const pct = (part: number, whole: number, locale = 'en') =>
  whole === 0 ? '–' : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(Math.round((part / whole) * 1000) / 10)}${locale === 'de' ? ' %' : '%'}`;

/** "just now", "5 min. ago", "vor 3 Std.": short and relative. */
export function ago(iso: string | null | undefined, locale = 'en', now = Date.now()): string {
  if (!iso) return '–';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  if (s < 60) return rtf.format(0, 'second');
  const m = Math.round(s / 60);
  if (m < 60) return rtf.format(-m, 'minute');
  const h = Math.round(m / 60);
  if (h < 48) return rtf.format(-h, 'hour');
  return rtf.format(-Math.round(h / 24), 'day');
}

export function dateTime(iso: string | null | undefined, locale = 'en'): string {
  if (!iso) return '–';
  return new Date(iso).toLocaleString(locale === 'en' ? 'en-GB' : locale, {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  }) + ' UTC';
}

export const platformLabel = (p: string) => (p === 'ios' ? 'iOS' : p === 'android' ? 'Android' : p);
