// Generated from packages/mail/src/auth.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Branded Supabase Auth mails (sign-in, invite) in the same layout as the transactional ones.
 * Supabase renders them with Go templates. The files live in server/supabase/templates
 * (written by `pnpm --filter @iauti/platform-mail generate`, checked by a test) and config.toml
 * points at them.
 *
 * The sign-in mail carries the 6-digit code (`{{ .Token }}`, also in the subject so phones offer
 * it above the keyboard) and a link to the dashboard's /auth/confirm with the hashed token.
 * Unlike the default PKCE link (`{{ .ConfirmationURL }}`), that link works in any browser or on
 * another device, and its confirm button POSTs, so mail scanners that open links cannot spend it.
 * `{{ .RedirectTo }}` is the login form's `/auth/confirm?next=…`, so the token joins with `&`.
 *
 * Language: `{{ .Data }}` is the user's metadata, whose `locale` the dashboard keeps (the login
 * form passes it when an account is created, the dashboard saves it on a language switch or a
 * sign-in). Each file holds the German and the English mail, picked by `IF_DE … ELSE … END`;
 * the subjects in config.toml do the same. Missing or anything but "de" is English.
 */
import { renderHtml } from './layout.ts';
import type { Locale } from './locale.ts';

const PLACEHOLDER = 'https://confirmation.invalid/';
export const CONFIRMATION_URL = '{{ .ConfirmationURL }}';
export const SIGN_IN_URL = '{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=email';
/** Go template: German when the user's metadata says `locale: "de"` (`and` stops at a missing key). */
export const IF_DE = '{{ if and .Data.locale (eq .Data.locale `de`) }}';
export const ELSE = '{{ else }}';
export const END = '{{ end }}';
const byLocale = (t: Record<Locale, string>) => `${IF_DE}${t.de}${ELSE}${t.en}${END}`;

export interface AuthTemplate {
  file: string;
  /** Both languages, as a Go template (config.toml). */
  subject: string;
  html: string;
  /** The href the action button gets. */
  link: string;
}

interface AuthCopy {
  subject: string;
  title: string;
  paragraphs: string[];
  label: string;
  footer: string;
}

const FOOTER = {
  en: 'If you did not ask for this, ignore this mail: nothing happens without the code or the link. Questions: support@iautilabs.com.',
  de: 'Wenn Sie das nicht angefordert haben, ignorieren Sie diese E-Mail: Ohne den Code oder den Link passiert nichts. Fragen: support@iautilabs.com.',
};

const page = (c: AuthCopy, locale: Locale, link: string, code?: string) =>
  renderHtml(c.title, { paragraphs: c.paragraphs, code, action: { label: c.label, url: PLACEHOLDER }, footer: c.footer }, locale).replaceAll(PLACEHOLDER, link);

const make = (file: string, copy: Record<Locale, AuthCopy>, link: string, code?: string): AuthTemplate => ({
  file,
  link,
  subject: byLocale({ en: copy.en.subject, de: copy.de.subject }),
  html: byLocale({ en: page(copy.en, 'en', link, code), de: page(copy.de, 'de', link, code) }),
});

export const authTemplates: AuthTemplate[] = [
  make(
    'magic-link.html',
    {
      en: {
        subject: '{{ .Token }} is your IAUTI Platform sign-in code',
        title: 'Sign in to IAUTI Platform',
        paragraphs: ['Enter this code on the sign-in page, or use the button on any device. Both work once and expire in an hour.'],
        label: 'Sign in',
        footer: FOOTER.en,
      },
      de: {
        subject: '{{ .Token }} ist Ihr Anmeldecode für IAUTI Platform',
        title: 'Bei IAUTI Platform anmelden',
        paragraphs: ['Geben Sie diesen Code auf der Anmeldeseite ein oder nutzen Sie die Schaltfläche auf einem beliebigen Gerät. Beides funktioniert einmal und läuft nach einer Stunde ab.'],
        label: 'Anmelden',
        footer: FOOTER.de,
      },
    },
    SIGN_IN_URL,
    '{{ .Token }}',
  ),
  make(
    'invite.html',
    {
      en: {
        subject: 'You are invited to IAUTI Platform',
        title: 'You are invited',
        paragraphs: ['You were invited to IAUTI Platform: versions in use, update rules and feedback for your apps. Accept to sign in.'],
        label: 'Accept the invite',
        footer: FOOTER.en,
      },
      de: {
        subject: 'Sie sind zu IAUTI Platform eingeladen',
        title: 'Sie sind eingeladen',
        paragraphs: ['Sie wurden zu IAUTI Platform eingeladen: Versionen im Einsatz, Update-Regeln und Feedback für Ihre Apps. Nehmen Sie an, um sich anzumelden.'],
        label: 'Einladung annehmen',
        footer: FOOTER.de,
      },
    },
    CONFIRMATION_URL,
  ),
];
