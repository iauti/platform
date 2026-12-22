import { Sidebar } from '@/components/sidebar';
import { projectBySlug } from '@/lib/projects';

export default async function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { projects, project, user, supabase, isAdmin } = await projectBySlug(slug);
  const { count } = await supabase
    .from('reports')
    .select('id', { count: 'exact', head: true })
    .eq('project_id', project.id)
    .eq('status', 'new');
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar slug={slug} projects={projects.map(({ slug, name }) => ({ slug, name }))} email={user.email ?? ''} newCount={count ?? 0} isAdmin={isAdmin} />
      <main className="min-w-0 flex-1 px-4 py-7 sm:px-6 md:px-10 md:py-9">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
