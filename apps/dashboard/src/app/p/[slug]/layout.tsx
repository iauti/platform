import Link from 'next/link';
import { LegalLinks } from '@/components/legal-links';
import { Sidebar } from '@/components/sidebar';
import { Notice, textLink } from '@/components/ui';
import { accountFor } from '@/lib/account';
import { installWarning } from '@/lib/billing';
import { projectBySlug } from '@/lib/projects';

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { projects, project, user, supabase, isAdmin } = await projectBySlug(slug);
  const [{ count }, { entitlements, usage }] = await Promise.all([
    supabase.from('reports').select('id', { count: 'exact', head: true }).eq('project_id', project.id).eq('status', 'new'),
    accountFor(supabase, project.account_id),
  ]);
  // Soft limit: a warning on every page, nothing is refused.
  const warning = installWarning(entitlements, usage.activeInstalls);
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar slug={slug} projects={projects.map(({ slug, name }) => ({ slug, name }))} email={user.email ?? ''} newCount={count ?? 0} isAdmin={isAdmin} />
      <main className="min-w-0 flex-1 px-4 py-7 sm:px-6 md:px-10 md:py-9">
        <div className="mx-auto max-w-6xl">
          {warning ? (
            <Notice tone={warning.tone} className="mb-6">
              {warning.text} <Link href={`/p/${slug}/billing`} className={textLink}>See plans</Link>
            </Notice>
          ) : null}
          {children}
          <LegalLinks className="mt-12 border-t border-line pt-5" />
        </div>
      </main>
    </div>
  );
}
