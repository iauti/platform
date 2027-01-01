import 'server-only';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { redirect as localRedirect } from '@/i18n/navigation';
import { supabaseServer } from './supabase/server';

/** The signed-in user, whether they are a platform admin, and the projects they can open (RLS decides). */
export const session = cache(async () => {
  const supabase = await supabaseServer();
  // getClaims verifies the JWT locally (no round trip to Auth); the proxy has already refreshed it.
  const [{ data: auth }, projectsRes, adminRes] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from('projects').select('id, slug, name, public_key, created_at, account_id').order('created_at'),
    supabase.rpc('is_admin'),
  ]);
  const claims = auth?.claims;
  if (!claims?.sub) localRedirect({ locale: await getLocale(), href: '/login' });
  if (projectsRes.error) throw new Error(`Could not load projects: ${projectsRes.error.message}`);
  const user = { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : undefined };
  // Platform admins count as members of every project, so `projects` above is all of them.
  return { supabase, user, projects: projectsRes.data ?? [], isAdmin: adminRes.data === true };
});

export const projectBySlug = cache(async (slug: string) => {
  const s = await session();
  const project = s.projects.find((p) => p.slug === slug);
  if (!project) notFound();
  return { ...s, project };
});
