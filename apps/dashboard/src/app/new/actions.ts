'use server';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';

export type CreateState = { error: string | null; slug: string; name: string };

export async function createProject(_: CreateState, form: FormData): Promise<CreateState> {
  const slug = String(form.get('slug') ?? '').trim().toLowerCase();
  const name = String(form.get('name') ?? '').trim();
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)) {
    return { error: 'Slug: 2–63 characters, lower-case letters, digits and dashes, not starting with a dash.', slug, name };
  }
  if (!name || name.length > 120) return { error: 'Name: 1–120 characters.', slug, name };
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc('create_project', { p_slug: slug, p_name: name });
  if (error) {
    const taken = error.code === '23505' || /duplicate|unique/i.test(error.message);
    return { error: taken ? `The slug “${slug}” is taken.` : error.message, slug, name };
  }
  redirect(`/p/${slug}/rules`);
}
