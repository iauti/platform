import { Markdown } from '@iauti/platform-editor/markdown';
import { getLocale, getTranslations } from 'next-intl/server';
import { inHistory } from '@iauti/platform-billing';
import { Link } from '@/i18n/navigation';
import { notFound } from 'next/navigation';
import { BackLink, Card, CardBody, EmptyState, Pill, buttonClass, segmentedGroup, segmentedOption } from '@/components/ui';
import { accountFor } from '@/lib/account';
import { dateTime, platformLabel } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { attachmentsOf, deviceOf, isKind, kindTone, STATUSES, storagePath } from '@/lib/reports';
import { setStatus } from '../actions';
import { ReplyBox } from './reply-box';

export async function generateMetadata() {
  const t = await getTranslations('Feedback');
  return { title: t('report.title') };
}

export default async function ReportPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id: rawId } = await params;
  const id = decodeURIComponent(rawId);
  const [t, locale] = await Promise.all([getTranslations('Feedback'), getLocale()]);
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
        <BackLink href={`/p/${slug}/feedback`}>{t('report.back')}</BackLink>
        <Card className="mt-4">
          <EmptyState
            title={t('report.olderTitle')}
            action={<Link href={`/p/${slug}/billing`} className={buttonClass('primary')}>{t('report.seePlans')}</Link>}
          >
            {t('report.olderBody', { plan: entitlements.planName, days: entitlements.historyDays })}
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
          <BackLink href={`/p/${slug}/feedback?status=${report.status}`}>{t('report.back')}</BackLink>
          <div className="flex items-center gap-2">
            <Pill tone={kindTone(report.kind)}>{isKind(report.kind) ? t(`kind.${report.kind}`) : report.kind}</Pill>
            <span className="text-label text-muted">{dateTime(report.created_at, locale)}</span>
          </div>
          <h1 className="line-clamp-2 text-subtitle font-extrabold tracking-title break-words text-ink">{report.message}</h1>
          <p className="text-control break-all text-muted">{report.email ?? t('report.noEmail')} · {t('report.id', { id: report.id })}</p>
        </div>
        <form action={setStatus} className="flex flex-wrap items-center gap-2.5">
          <input type="hidden" name="project" value={project.id} />
          <input type="hidden" name="report" value={report.id} />
          <input type="hidden" name="slug" value={slug} />
          <span className="text-label font-semibold text-muted">{t('statusLabel')}</span>
          <div className={segmentedGroup('plain')}>
            {STATUSES.map((s) => (
              <button
                key={s}
                name="status"
                value={s}
                aria-pressed={s === report.status}
                className={`${segmentedOption(s === report.status, 'plain')} capitalize`}
              >
                {t(`status.${s}`)}
              </button>
            ))}
          </div>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card title={t('report.thread')}>
            <ol className="divide-y divide-divider border-t border-divider">
              {thread.map((m) => (
                <li key={m.id} className={`px-5 py-4 sm:px-6 ${m.author === 'team' ? 'bg-accent-wash' : ''}`}>
                  <div className="mb-1.5 flex items-center gap-2 text-label text-muted">
                    <span className={`font-bold ${m.author === 'team' ? 'text-accent-text' : 'text-ink'}`}>{m.author === 'team' ? t('report.team') : t('report.user')}</span>
                    <span>{dateTime(m.created_at, locale)}</span>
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
            <Card title={t('report.attachments', { count: attachments.length })}>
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
                        <div className="grid aspect-[3/4] place-items-center bg-ground text-label text-muted">{url ? t('report.file') : t('report.unavailable')}</div>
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
          {/* The fact names are the SDK's field names (platform, osVersion …), shown as they are. */}
          <Facts title={t('report.device')} facts={{ ...device, platform: device.platform ? platformLabel(device.platform) : undefined, install: report.install_id ?? undefined }} />
          <Facts title={t('report.updateState')} facts={update} empty={t('report.noUpdateState')} />
          <Facts title={t('report.context')} facts={context} empty={t('report.noContext')} />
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
