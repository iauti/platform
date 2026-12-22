import type { Metadata } from 'next';
import { Card, PageHeader } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';
import { projectBySlug } from '@/lib/projects';
import { compareVersions } from '@/lib/versions';
import { ManifestEditor } from './manifest-editor';

export const metadata: Metadata = { title: 'Update rules' };

export default async function Rules({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, project, user } = await projectBySlug(slug);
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

  const snippet = `createPlatform({ app: '${slug}' })
  .use(reactNativePlatform())
  .use(platformCloud({ key: '${project.public_key}' }))`;

  return (
    <>
      <PageHeader
        title="Update rules"
        description="What your apps read on every launch: which versions must or should update, where the store is, messages per language, notices, feedback and review settings."
      />
      <ManifestEditor project={project.id} slug={slug} live={live} history={historyRes.data ?? []} userId={user.id} members={members} versions={versions} />

      <Card className="mt-6" title="Connect your app">
        <div className="space-y-4 p-4">
          <div>
            <div className="mb-1 text-xs font-medium text-gray-500">Public key (ships inside the app; it can only read the manifest and send data)</div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-gray-50 px-2 py-1 font-mono text-xs break-all">{project.public_key}</code>
              <CopyButton text={project.public_key} />
            </div>
          </div>
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-gray-500">
              <span>React Native, with <code className="font-mono">@iauti/platform-cloud</code></span>
              <CopyButton text={snippet} label="Copy snippet" />
            </div>
            <pre className="overflow-x-auto rounded-md bg-gray-900 p-3 font-mono text-xs leading-5 text-gray-100">{snippet}</pre>
          </div>
        </div>
      </Card>
    </>
  );
}
