'use server';
import { getLocale } from 'next-intl/server';
import { isInviteErrorCode } from '@iauti/platform-team';
import { redirect as localRedirect } from '@/i18n/navigation';
import { supabaseServer } from '@/lib/supabase/server';

/** Accept as the signed-in user; the database checks the address, expiry and the owner's plan. */
export async function acceptInvite(form: FormData) {
  const token = String(form.get('token') ?? '');
  const supabase = await supabaseServer();
  const { data: slug, error } = await supabase.rpc('accept_invite', { p_token: token });
  if (error || !slug) {
    // The page words the code (Invite.errors) in the reader's language.
    const code = isInviteErrorCode(error?.code) ? error.code : 'unknown';
    localRedirect({ locale: await getLocale(), href: `/invite/${encodeURIComponent(token)}?error=${code}` });
  }
  localRedirect({ locale: await getLocale(), href: `/p/${slug}` });
}
