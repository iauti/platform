import type { Metadata } from 'next';
import { Card, PageHeader, Table } from '@/components/ui';
import { CopyButton } from '@/components/copy-button';
import { platformLabel } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { manifestPlatforms } from '@/lib/versions';
import { ManifestEditor } from './manifest-editor';

export const metadata: Metadata = { title: 'Update rules' };

export default async function Rules({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase, project, user } = await projectBySlug(slug);
  const [liveRes, historyRes] = await Promise.all([
    supabase.from('manifests').select('manifest, revision, updated_at').eq('project_id', project.id).maybeSingle(),
    supabase.from('manifest_history').select('revision, published_at, published_by, manifest').eq('project_id', project.id).order('revision', { ascending: false }).limit(50),
  ]);
  if (liveRes.error) throw new Error(liveRes.error.message);
  if (historyRes.error) throw new Error(historyRes.error.message);
  const live = liveRes.data ?? { manifest: { schemaVersion: 1, app: slug, manifestVersion: 0, platforms: {} }, revision: 0, updated_at: project.created_at };

  const m = (live.manifest ?? {}) as { rules?: unknown[]; notices?: unknown[] };
  const platforms = Object.entries(manifestPlatforms(live.manifest));
  const snippet = `createAppOps({ app: '${slug}' })
  .use(reactNativePlatform())
  .use(appOpsCloud({ key: '${project.public_key}' }))`;

  return (
    <>
      <PageHeader title="Update rules" description="The manifest your apps read on launch: minimum and latest versions, rules, notices, feedback and review settings." />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Card title="Platforms" className="sm:col-span-2">
          <Table head={['Platform', 'Minimum', 'Latest']} empty="No platforms yet. Add them under platforms.">
            {platforms.map(([p, t]) => (
              <tr key={p}>
                <td>{platformLabel(p)}</td>
                <td className="font-mono">{t.minimum ?? '–'}</td>
                <td className="font-mono">{t.latest ?? '–'}</td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Live">
          <dl className="divide-y divide-line">
            <div className="flex justify-between px-4 py-2"><dt className="text-gray-500">Rules</dt><dd className="tabular-nums">{Array.isArray(m.rules) ? m.rules.length : 0}</dd></div>
            <div className="flex justify-between px-4 py-2"><dt className="text-gray-500">Notices</dt><dd className="tabular-nums">{Array.isArray(m.notices) ? m.notices.length : 0}</dd></div>
            <div className="flex justify-between px-4 py-2"><dt className="text-gray-500">Revision</dt><dd className="tabular-nums">{live.revision}</dd></div>
          </dl>
        </Card>
      </div>

      <ManifestEditor project={project.id} slug={slug} live={live} history={historyRes.data ?? []} userId={user.id} />

      <Card className="mt-6" title="Connect your app">
        <div className="space-y-4 p-4">
          <div>
            <div className="mb-1 text-xs font-medium text-gray-500">Public key (ships inside the app; it can only read the manifest and send data)</div>
            <div className="flex items-center gap-2">
              <code className="rounded bg-gray-50 px-2 py-1 font-mono text-xs">{project.public_key}</code>
              <CopyButton text={project.public_key} />
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-medium text-gray-500">
              <span>React Native, with <code className="font-mono">@appops/plugin-cloud</code></span>
              <CopyButton text={snippet} label="Copy snippet" />
            </div>
            <pre className="overflow-x-auto rounded-md bg-gray-900 p-3 font-mono text-xs leading-5 text-gray-100">{snippet}</pre>
          </div>
        </div>
      </Card>
    </>
  );
}
