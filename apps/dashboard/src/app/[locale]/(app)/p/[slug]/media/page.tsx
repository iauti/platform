import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui';
import { imagesIn } from '@/lib/images';
import { projectBySlug } from '@/lib/projects';
import { MediaLibrary } from './media-library';

export const metadata: Metadata = { title: 'Media' };

export default async function Media({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, project } = await projectBySlug(slug);
  const { data: live } = await supabase.from('manifests').select('manifest').eq('project_id', project.id).maybeSingle();
  return (
    <>
      <PageHeader
        title="Media"
        description="Images for your update screens. Upload them here or in Update rules, then pick one for a platform or a rule."
      />
      <MediaLibrary project={project.id} slug={slug} inUse={[...imagesIn(live?.manifest)]} />
    </>
  );
}
