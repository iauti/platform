import { getTranslations } from 'next-intl/server';
import { Card, CardBody, Code, PageHeader, labelClass } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';
import { SdkSnippets } from '@/components/sdk-snippets';
import { highlightSnippets } from '@/lib/highlight';
import { projectBySlug } from '@/lib/projects';
import { apiHostFor, initialSdk, setupSnippets } from '@/lib/snippets';
import { compareVersions } from '@/lib/versions';
import { ManifestEditor } from './manifest-editor';

export async function generateMetadata() {
  const t = await getTranslations('Rules');
  return { title: t('title') };
}

export default async function Rules({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [{ supabase, project, user }, t] = await Promise.all([projectBySlug(slug), getTranslations('Rules')]);
  const [liveRes, historyRes, membersRes, versionsRes] = await Promise.all([
    supabase.from('manifests').select('manifest, revision, updated_at').eq('project_id', project.id).maybeSingle(),
    supabase.from('manifest_history').select('revision, published_at, published_by, manifest').eq('project_id', project.id).order('revision', { ascending: false }).limit(50),
    supabase.rpc('project_members', { p_project: project.id }),
    supabase.rpc('version_breakdown', { p_project: project.id, p_days: 30 }),
  ]);
  if (liveRes.error) throw new Error(liveRes.error.message);
  if (historyRes.error) throw new Error(historyRes.error.message);
  const live = liveRes.data ?? { manifest: { schemaVersion: 1, app: slug, manifestVersion: 0, platforms: {} }, revision: 0, updated_at: project.created_at };

  // Admins who are not members are missing here; their id shows shortened instead.
  const members = Object.fromEntries((membersRes.data ?? []).map((m) => [m.user_id, m.email]));
  const byPlatform = new Map<string, string[]>();
  for (const r of versionsRes.data ?? []) byPlatform.set(r.platform, [...(byPlatform.get(r.platform) ?? []), r.app_version]);
  // Newest first, per platform: suggestions in the version fields.
  const versions = Object.fromEntries([...byPlatform].map(([p, list]) => [p, [...new Set(list)].sort((a, b) => compareVersions(b, a))]));

  const snippets = await highlightSnippets(setupSnippets({ slug, publicKey: project.public_key, apiHost: apiHostFor(process.env.NEXT_PUBLIC_SUPABASE_URL) }));
  // The platforms the rules cover or that have checked in pick the first tab.
  const platforms = [...Object.keys((live.manifest as { platforms?: object }).platforms ?? {}), ...byPlatform.keys()];

  return (
    <>
      <PageHeader title={t('title')} description={t('description')} />
      <ManifestEditor project={project.id} slug={slug} live={live} history={historyRes.data ?? []} userId={user.id} members={members} versions={versions} />

      <Card className="mt-6" title={t('connect.title')}>
        <CardBody className="space-y-5">
          <div>
            <div className={`${labelClass} mb-1.5`}>{t('connect.publicKey')}</div>
            <div className="flex flex-wrap items-center gap-2">
              <Code className="break-all">{project.public_key}</Code>
              <CopyButton text={project.public_key} />
            </div>
          </div>
          <SdkSnippets snippets={snippets} initial={initialSdk(platforms)} />
        </CardBody>
      </Card>
    </>
  );
}
