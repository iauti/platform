import { Markdown } from '@iauti/platform-editor/markdown';
import type { Metadata } from 'next';
import { inHistory } from '@iauti/platform-billing';
import { Link } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { BackLink, Card, CardBody, EmptyState, Pill, buttonClass, segmentedGroup, segmentedOption } from '@/components/ui';
import { accountFor } from '@/lib/account';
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
  const { entitlements } = await accountFor(supabase, project.account_id);
  if (!inHistory(entitlements, report.created_at)) {
    return (
      <>
        <BackLink href={`/p/${slug}/feedback`}>Feedback</BackLink>
        <Card className="mt-4">
          <EmptyState
            title="Older than your plan’s history"
            action={<Link href={`/p/${slug}/billing`} className={buttonClass('primary')}>See plans</Link>}
          >
            The {entitlements.planName} plan shows the last {entitlements.historyDays} days of feedback. This report is older; it is kept, and Pro and Studio show a year.
          </EmptyState>
        </Card>
      </>
    );
  }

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
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <BackLink href={`/p/${slug}/feedback?status=${report.status}`}>Feedback</BackLink>
          <div className="flex items-center gap-2">
            <Pill tone={kindTone(report.kind)}>{report.kind}</Pill>
            <span className="text-label text-muted">{dateTime(report.created_at)}</span>
          </div>
          <h1 className="line-clamp-2 text-subtitle font-extrabold tracking-title break-words text-ink">{report.message}</h1>
          <p className="text-control break-all text-muted">{report.email ?? 'No email given'} · report {report.id}</p>
        </div>
        <form action={setStatus} className="flex flex-wrap items-center gap-2.5">
          <input type="hidden" name="project" value={project.id} />
          <input type="hidden" name="report" value={report.id} />
          <input type="hidden" name="slug" value={slug} />
          <span className="text-label font-semibold text-muted">Status</span>
          <div className={segmentedGroup('plain')}>
            {STATUSES.map((s) => (
              <button
                key={s}
                name="status"
                value={s}
                aria-pressed={s === report.status}
                className={`${segmentedOption(s === report.status, 'plain')} capitalize`}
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
            <ol className="divide-y divide-divider border-t border-divider">
              {thread.map((m) => (
                <li key={m.id} className={`px-5 py-4 sm:px-6 ${m.author === 'team' ? 'bg-accent-wash' : ''}`}>
                  <div className="mb-1.5 flex items-center gap-2 text-label text-muted">
                    <span className={`font-bold ${m.author === 'team' ? 'text-accent-text' : 'text-ink'}`}>{m.author === 'team' ? 'Team' : 'User'}</span>
                    <span>{dateTime(m.created_at)}</span>
                  </div>
                  {/* Team replies are Markdown; what users write is shown as typed. */}
                  {m.author === 'team' ? <Markdown source={m.body} className="text-ink" /> : <p className="whitespace-pre-wrap break-words text-ink">{m.body}</p>}
                </li>
              ))}
            </ol>
            <div className="border-t border-divider px-5 py-5 sm:px-6">
              <ReplyBox project={project.id} report={report.id} slug={slug} />
            </div>
          </Card>
          {attachments.length ? (
            <Card title={`Attachments (${attachments.length})`}>
              <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {attachments.map((a, i) => {
                  const path = storagePath(a.url);
                  const url = path ? signed.get(path) : a.url && /^https:\/\//.test(a.url) ? a.url : undefined;
                  return (
                    <figure key={i} className="overflow-hidden rounded-field border border-line">
                      {url && a.contentType.startsWith('image/') ? (
                        <a href={url} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
                          <img src={url} alt={a.filename} className="aspect-[3/4] w-full bg-ground object-contain" />
                        </a>
                      ) : (
                        <div className="grid aspect-[3/4] place-items-center bg-ground text-label text-muted">{url ? 'file' : 'not available'}</div>
                      )}
                      <figcaption className="truncate border-t border-line px-2.5 py-1.5 text-label text-body-2">
                        {url ? <a href={url} target="_blank" rel="noreferrer" className="hover:text-accent-text">{a.filename}</a> : a.filename}
                      </figcaption>
                    </figure>
                  );
                })}
              </CardBody>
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
        <dl className="divide-y divide-divider">
          {entries.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-5 py-2.5 sm:px-6">
              <dt className="text-label text-muted">{k}</dt>
              <dd className="truncate text-right font-mono text-label text-ink" title={v}>{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="px-5 pb-5 text-control text-muted sm:px-6">{empty ?? '–'}</p>
      )}
    </Card>
  );
}
