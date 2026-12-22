'use server';
import { revalidatePath } from 'next/cache';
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
