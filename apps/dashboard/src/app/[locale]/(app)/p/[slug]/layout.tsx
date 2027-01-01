import { Link } from '@/i18n/navigation';
import { LegalLinks } from '@/components/legal-links';
import { Sidebar } from '@/components/sidebar';
import { Notice, textLink } from '@/components/ui';
import { accountFor } from '@/lib/account';
import { installWarning } from '@/lib/billing';
import { COMPANY } from '@/lib/legal';
import { projectBySlug } from '@/lib/projects';

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { projects, project, user, supabase, isAdmin } = await projectBySlug(slug);
  const [{ count }, { entitlements, usage, installState }] = await Promise.all([
    supabase.from('reports').select('id', { count: 'exact', head: true }).eq('project_id', project.id).eq('status', 'new'),
    accountFor(supabase, project.account_id),
  ]);
  // Over the limit: a warning on every page; past the grace, screenshots and cloud push pause.
  const warning = installWarning(entitlements, usage.activeInstalls, installState);
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar slug={slug} projects={projects.map(({ slug, name }) => ({ slug, name }))} email={user.email ?? ''} newCount={count ?? 0} isAdmin={isAdmin} />
      <main className="min-w-0 flex-1 px-4 py-7 sm:px-6 md:px-10 md:py-9">
        <div className="mx-auto max-w-6xl">
          {warning ? (
            <Notice tone={warning.tone} className="mb-6">
              {warning.text}{' '}
              {warning.contact ? (
                <a href={`mailto:${COMPANY.email}`} className={textLink}>Contact us</a>
              ) : (
                <Link href={`/p/${slug}/billing`} className={textLink}>See plans</Link>
              )}
            </Notice>
          ) : null}
          {children}
          <LegalLinks className="mt-12 border-t border-line pt-5" />
        </div>
      </main>
    </div>
  );
}
