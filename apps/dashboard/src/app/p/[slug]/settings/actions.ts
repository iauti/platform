'use server';
import { revalidatePath } from 'next/cache';
import { preferencesFromForm } from '@/lib/notification-prefs';
import { supabaseServer } from '@/lib/supabase/server';

export type RenameState = { error: string | null; saved: boolean };

export async function renameProject(_: RenameState, form: FormData): Promise<RenameState> {
  const id = String(form.get('project') ?? '');
  const slug = String(form.get('slug') ?? '');
  const name = String(form.get('name') ?? '').trim();
  if (!name || name.length > 120) return { error: 'Name: 1–120 characters.', saved: false };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.from('projects').update({ name }).eq('id', id).select('id');
  if (error) return { error: error.message, saved: false };
  if (!data?.length) return { error: 'Not saved: you may not be a member of this project.', saved: false };
  revalidatePath(`/p/${slug}`, 'layout');
  return { error: null, saved: true };
}

export type PreferencesState = { error: string | null; saved: boolean };

/** The signed-in member's mail for this project (RLS: only their own row, only as a member). */
export async function savePreferences(_: PreferencesState, form: FormData): Promise<PreferencesState> {
  const project = String(form.get('project') ?? '');
  const slug = String(form.get('slug') ?? '');
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: 'Sign in again.', saved: false };
  const { error } = await supabase
    .from('notification_preferences')
    .upsert({ project_id: project, user_id: auth.user.id, ...preferencesFromForm(form), updated_at: new Date().toISOString() }, { onConflict: 'project_id,user_id' });
  if (error) return { error: 'Not saved: you may not be a member of this project.', saved: false };
  revalidatePath(`/p/${slug}/settings`);
  return { error: null, saved: true };
}
