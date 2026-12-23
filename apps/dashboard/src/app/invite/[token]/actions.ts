'use server';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { inviteDbError } from '@/lib/team';

/** Accept as the signed-in user; the database checks the address, expiry and the owner's plan. */
export async function acceptInvite(form: FormData) {
  const token = String(form.get('token') ?? '');
  const supabase = await supabaseServer();
  const { data: slug, error } = await supabase.rpc('accept_invite', { p_token: token });
  if (error || !slug) {
    redirect(`/invite/${encodeURIComponent(token)}?error=${encodeURIComponent(inviteDbError(error, 'Could not join. Try again.') ?? 'Could not join. Try again.')}`);
  }
  redirect(`/p/${slug}`);
}
