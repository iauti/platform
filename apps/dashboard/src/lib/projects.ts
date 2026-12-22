import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { supabaseServer } from './supabase/server';

/** The signed-in user, whether they are a platform admin, and the projects they can open (RLS decides). */
export const session = cache(async () => {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect('/login');
  const { data: projects, error } = await supabase
    .from('projects')
    .select('id, slug, name, public_key, created_at')
    .order('created_at');
  if (error) throw new Error(`Could not load projects: ${error.message}`);
  // Platform admins count as members of every project, so `projects` above is all of them.
  const { data: isAdmin } = await supabase.rpc('is_admin');
  return { supabase, user: data.user, projects: projects ?? [], isAdmin: isAdmin === true };
});

export const projectBySlug = cache(async (slug: string) => {
  const s = await session();
  const project = s.projects.find((p) => p.slug === slug);
  if (!project) notFound();
  return { ...s, project };
});
