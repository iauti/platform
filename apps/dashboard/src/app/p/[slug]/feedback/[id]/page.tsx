import { Markdown } from '@iauti/platform-editor/markdown';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, Chip } from '@/components/ui';
import { dateTime, platformLabel } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { attachmentsOf, deviceOf, kindTone, STATUSES, storagePath } from '@/lib/reports';
import { setStatus } from '../actions';
import { ReplyBox } from './reply-box';

export const metadata: Metadata = { title: 'Report' };

export default async function ReportPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id: rawId } = await params;
  const id = decodeURIComponent(rawId);
  const { supabase, project } = await projectBySlug(slug);

  const [reportRes, messagesRes] = await Promise.all([
    supabase.from('reports').select('*').eq('project_id', project.id).eq('id', id).maybeSingle(),
    supabase.from('messages').select('id, author, body, created_at').eq('project_id', project.id).eq('report_id', id).order('created_at'),
  ]);
  if (reportRes.error) throw new Error(reportRes.error.message);
  const report = reportRes.data;
  if (!report) notFound();

  const device = deviceOf(report.device);
  const context = deviceOf(report.context);
  const update = deviceOf(report.update_state);
  const attachments = attachmentsOf(report.attachments);
  const paths = attachments.map((a) => storagePath(a.url)).filter((p): p is string => Boolean(p));
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from('appops-attachments').createSignedUrls(paths, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }
  const thread = [
    { id: 'report', author: 'user', body: report.message, created_at: report.created_at },
    ...(messagesRes.data ?? []),
  ];

  return (
    <>
      <div className="mb-4 text-sm">
        <Link href={`/p/${slug}/feedback?status=${report.status}`} className="text-gray-500 hover:text-gray-800">← Feedback</Link>
      </div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2">
            <Chip tone={kindTone(report.kind)}>{report.kind}</Chip>
            <span className="text-gray-500">{dateTime(report.created_at)}</span>
          </div>
          <h1 className="line-clamp-2 text-lg font-semibold text-gray-900">{report.message}</h1>
          <p className="mt-1 text-gray-500">{report.email ?? 'No email given'} · report {report.id}</p>
        </div>
        <form action={setStatus} className="flex items-center gap-2">
          <input type="hidden" name="project" value={project.id} />
          <input type="hidden" name="report" value={report.id} />
          <input type="hidden" name="slug" value={slug} />
          <span className="text-xs text-gray-500">Status</span>
          <div className="inline-flex rounded-md border border-line bg-white p-0.5">
            {STATUSES.map((s) => (
              <button
                key={s}
                name="status"
                value={s}
                className={`rounded px-2.5 py-1 text-xs font-medium capitalize ${s === report.status ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
              >
                {s}
              </button>
            ))}
          </div>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title="Thread">
            <ol className="divide-y divide-line">
              {thread.map((m) => (
                <li key={m.id} className={`px-4 py-3 ${m.author === 'team' ? 'bg-accent-soft/50' : ''}`}>
                  <div className="mb-1 flex items-center gap-2 text-xs text-gray-500">
                    <span className={`font-medium ${m.author === 'team' ? 'text-accent' : 'text-gray-700'}`}>{m.author === 'team' ? 'Team' : 'User'}</span>
                    <span>{dateTime(m.created_at)}</span>
                  </div>
                  {/* Team replies are Markdown; what users write is shown as typed. */}
                  {m.author === 'team' ? <Markdown source={m.body} className="text-gray-900" /> : <p className="whitespace-pre-wrap text-gray-900">{m.body}</p>}
                </li>
              ))}
            </ol>
            <div className="border-t border-line p-4">
              <ReplyBox project={project.id} report={report.id} slug={slug} />
            </div>
          </Card>
          {attachments.length ? (
            <Card title={`Attachments (${attachments.length})`}>
              <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
                {attachments.map((a, i) => {
                  const path = storagePath(a.url);
                  const url = path ? signed.get(path) : a.url && /^https:\/\//.test(a.url) ? a.url : undefined;
                  return (
                    <figure key={i} className="overflow-hidden rounded-md border border-line">
                      {url && a.contentType.startsWith('image/') ? (
                        <a href={url} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
                          <img src={url} alt={a.filename} className="aspect-[3/4] w-full bg-gray-50 object-contain" />
                        </a>
                      ) : (
                        <div className="grid aspect-[3/4] place-items-center bg-gray-50 text-xs text-gray-400">{url ? 'file' : 'not available'}</div>
                      )}
                      <figcaption className="truncate border-t border-line px-2 py-1 text-xs text-gray-600">
                        {url ? <a href={url} target="_blank" rel="noreferrer" className="hover:text-accent">{a.filename}</a> : a.filename}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="space-y-6">
          <Facts title="Device" facts={{ ...device, platform: device.platform ? platformLabel(device.platform) : undefined, install: report.install_id ?? undefined }} />
          <Facts title="Update state" facts={update} empty="No update decision sent." />
          <Facts title="Context" facts={context} empty="No extra context." />
        </div>
      </div>
    </>
  );
}

function Facts({ title, facts, empty }: { title: string; facts: Record<string, string | undefined>; empty?: string }) {
  const entries = Object.entries(facts).filter((e): e is [string, string] => Boolean(e[1]));
  return (
    <Card title={title}>
      {entries.length ? (
        <dl className="divide-y divide-line">
          {entries.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-2">
              <dt className="text-gray-500">{k}</dt>
              <dd className="truncate text-right font-mono text-xs text-gray-900" title={v}>{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="px-4 py-3 text-gray-500">{empty ?? '–'}</p>
      )}
    </Card>
  );
}
