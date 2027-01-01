'use server';
import { revalidateLocalized } from '@/i18n/server';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect as localRedirect } from '@/i18n/navigation';
import { preferencesFromForm, savePreferencesRow } from '@/lib/notification-prefs';
import { supabaseEnv } from '@/lib/supabase/env';
import { supabaseServer } from '@/lib/supabase/server';
import { callInvite, inviteErrorOf } from '@/lib/team';

export type RenameState = { error: string | null; saved: boolean };

export async function renameProject(_: RenameState, form: FormData): Promise<RenameState> {
  const id = String(form.get('project') ?? '');
  const slug = String(form.get('slug') ?? '');
  const name = String(form.get('name') ?? '').trim();
  const t = await getTranslations('Settings');
  if (!name || name.length > 120) return { error: t('errors.nameLength'), saved: false };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from('projects').update({ name }).eq('id', id).select('id');
  if (error) return { error: t('errors.notSaved'), saved: false };
  if (!data?.length) return { error: t('errors.notMember'), saved: false };
  revalidateLocalized(`/p/${slug}`, 'layout');
  return { error: null, saved: true };
}

export type PreferencesState = { error: string | null; saved: boolean };

/** The signed-in member's mail for this project (RLS: only their own row, only as a member). */
export async function savePreferences(_: PreferencesState, form: FormData): Promise<PreferencesState> {
  const project = String(form.get('project') ?? '');
  const slug = String(form.get('slug') ?? '');
  const t = await getTranslations('Settings');
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: t('errors.signIn'), saved: false };
  const { error } = await savePreferencesRow(supabase.from('notification_preferences'), project, auth.user.id, preferencesFromForm(form));
  if (error) return { error: t('errors.notMember'), saved: false };
  revalidateLocalized(`/p/${slug}/settings`);
  return { error: null, saved: true };
}

export type InviteState = { error: string | null; sent: { email: string; mailed: boolean; acceptUrl: string } | null };

/** Invite by email through the team edge function (it checks owner and plan, and sends the mail). */
export async function inviteMember(_: InviteState, form: FormData): Promise<InviteState> {
  const project = String(form.get('project') ?? '');
  const slug = String(form.get('slug') ?? '');
  const supabase = await supabaseServer();
  // The access token is only forwarded; the edge function verifies it with Supabase Auth.
  const t = await getTranslations('Settings');
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { error: t('team.errors.signIn'), sent: null };
  const { url: supabaseUrl, key } = supabaseEnv();
  const result = await callInvite({ projectId: project, email: String(form.get('email') ?? ''), locale: await getLocale() }, { supabaseUrl, anonKey: key, accessToken: data.session.access_token });
  if (!result.ok) return { error: t(`team.errors.${result.error}`), sent: null };
  revalidateLocalized(`/p/${slug}/settings`);
  return { error: null, sent: { email: result.email, mailed: result.mailed, acceptUrl: result.acceptUrl } };
}

export async function revokeInvite(form: FormData) {
  const slug = String(form.get('slug') ?? '');
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('revoke_invite', { p_invite: String(form.get('invite') ?? '') });
  if (error) localRedirect({ locale: await getLocale(), href: `/p/${slug}/settings?team_error=${inviteErrorOf(error.code) ?? 'notWithdrawn'}#members` });
  revalidateLocalized(`/p/${slug}/settings`);
}

/** An owner removes a member, or a member leaves (then the project is gone for them). */
export async function removeMember(form: FormData) {
  const slug = String(form.get('slug') ?? '');
  const user = String(form.get('user') ?? '');
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getClaims();
  const { error } = await supabase.rpc('remove_member', { p_project: String(form.get('project') ?? ''), p_user: user });
  if (error) localRedirect({ locale: await getLocale(), href: `/p/${slug}/settings?team_error=${inviteErrorOf(error.code) ?? 'notRemoved'}#members` });
  if (auth?.claims?.sub === user) localRedirect({ locale: await getLocale(), href: '/dashboard' });
  revalidateLocalized(`/p/${slug}/settings`);
}
