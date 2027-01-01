// Generated from packages/mail/src/locale.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The languages mails go out in: the dashboard's (English, German). The recipient's choice is
 * stored with their account (Supabase Auth user metadata `locale`, saved when they switch the
 * dashboard's language or sign in from a German page); anything else, or nothing, is English.
 */
export const MAIL_LOCALES = ['en', 'de'] as const;
export type Locale = (typeof MAIL_LOCALES)[number];

/** 'de' (or 'de-AT', 'DE' …) → 'de'; anything else → 'en'. */
export function mailLocale(value: unknown): Locale {
  return typeof value === 'string' && /^de(?:[-_]|$)/i.test(value.trim()) ? 'de' : 'en';
}

/** The Intl locale a mail formats numbers and dates with. */
export const intlLocale = (locale: Locale) => (locale === 'de' ? 'de' : 'en-GB');
