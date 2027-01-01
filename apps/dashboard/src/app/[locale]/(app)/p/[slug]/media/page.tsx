import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/ui';
import { imagesIn } from '@/lib/images';
import { projectBySlug } from '@/lib/projects';
import { MediaLibrary } from './media-library';

export async function generateMetadata() {
  const t = await getTranslations('Media');
  return { title: t('title') };
}

export default async function Media({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [{ supabase, project }, t] = await Promise.all([projectBySlug(slug), getTranslations('Media')]);
  const { data: live } = await supabase.from('manifests').select('manifest').eq('project_id', project.id).maybeSingle();
  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <MediaLibrary project={project.id} slug={slug} inUse={[...imagesIn(live?.manifest)]} />
    </>
  );
}
