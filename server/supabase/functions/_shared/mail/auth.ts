// Generated from packages/mail/src/auth.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * Branded Supabase Auth mails (magic link, invite) in the same layout as the transactional
 * ones. Supabase renders them with Go templates, so the link is `{{ .ConfirmationURL }}`.
 * The files live in server/supabase/templates (written by `pnpm --filter @iauti/platform-mail
 * generate`, checked by a test) and config.toml points at them.
 */
import { renderHtml } from './layout.ts';

const PLACEHOLDER = 'https://confirmation.invalid/';
const CONFIRMATION_URL = '{{ .ConfirmationURL }}';

export interface AuthTemplate {
  file: string;
  subject: string;
  html: string;
}

const make = (file: string, subject: string, title: string, paragraphs: string[], label: string): AuthTemplate => ({
  file,
  subject,
  html: renderHtml(title, {
    paragraphs,
    action: { label, url: PLACEHOLDER },
    footer: 'If you did not ask for this, ignore this mail: nothing happens without the link. Questions: support@iautilabs.com.',
  }).replaceAll(PLACEHOLDER, CONFIRMATION_URL),
});

export const authTemplates: AuthTemplate[] = [
  make(
    'magic-link.html',
    'Your IAUTI Platform sign-in link',
    'Sign in to IAUTI Platform',
    ['Use the button below to sign in. The link works once and expires in an hour.'],
    'Sign in',
  ),
  make(
    'invite.html',
    'You are invited to IAUTI Platform',
    'You are invited',
    ['You were invited to IAUTI Platform: versions in use, update rules and feedback for your apps. Accept to sign in.'],
    'Accept the invite',
  ),
];
