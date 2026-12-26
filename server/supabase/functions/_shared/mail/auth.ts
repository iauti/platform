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
 */
import { renderHtml } from './layout.ts';

const PLACEHOLDER = 'https://confirmation.invalid/';
export const CONFIRMATION_URL = '{{ .ConfirmationURL }}';
export const SIGN_IN_URL = '{{ .RedirectTo }}&amp;token_hash={{ .TokenHash }}&amp;type=email';

export interface AuthTemplate {
  file: string;
  subject: string;
  html: string;
  /** The href the action button gets. */
  link: string;
}

const make = (
  file: string,
  subject: string,
  title: string,
  paragraphs: string[],
  label: string,
  link: string,
  code?: string,
): AuthTemplate => ({
  file,
  subject,
  link,
  html: renderHtml(title, {
    paragraphs,
    code,
    action: { label, url: PLACEHOLDER },
    footer: 'If you did not ask for this, ignore this mail: nothing happens without the code or the link. Questions: support@iautilabs.com.',
  }).replaceAll(PLACEHOLDER, link),
});

export const authTemplates: AuthTemplate[] = [
  make(
    'magic-link.html',
    '{{ .Token }} is your IAUTI Platform sign-in code',
    'Sign in to IAUTI Platform',
    ['Enter this code on the sign-in page, or use the button on any device. Both work once and expire in an hour.'],
    'Sign in',
    SIGN_IN_URL,
    '{{ .Token }}',
  ),
  make(
    'invite.html',
    'You are invited to IAUTI Platform',
    'You are invited',
    ['You were invited to IAUTI Platform: versions in use, update rules and feedback for your apps. Accept to sign in.'],
    'Accept the invite',
    CONFIRMATION_URL,
  ),
];
