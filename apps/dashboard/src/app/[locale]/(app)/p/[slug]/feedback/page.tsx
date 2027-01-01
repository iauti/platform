import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { historyWindow } from '@iauti/platform-billing';
import { Card, CardFoot, PageHeader, Pill, TabLinks, Table, table, textLink } from '@/components/ui';
import { FilterBar } from '@/components/filter-bar';
import { readFilters } from '@/lib/filters';
import { ago, platformLabel } from '@/lib/format';
import { accountFor } from '@/lib/account';
import { projectBySlug } from '@/lib/projects';
import { deviceOf, isKind, isStatus, kindTone, STATUSES } from '@/lib/reports';

export async function generateMetadata() {
  const t = await getTranslations('Feedback');
  return { title: t('title') };
}

export default async function Inbox({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const search = await searchParams;
  const status = isStatus(search.status) ? search.status : 'new';
  const filters = readFilters(search);
  const [t, locale] = await Promise.all([getTranslations('Feedback'), getLocale()]);
  const { supabase, project } = await projectBySlug(slug);
  // The plan's history: Free shows the last 30 days, Indie 90, Pro and Studio a year.
  const { entitlements } = await accountFor(supabase, project.account_id);
  const since = historyWindow(entitlements, entitlements.historyDays).since.toISOString();

  const count = (s: string) =>
    supabase.from('reports').select('id', { count: 'exact', head: true }).eq('project_id', project.id).eq('status', s).gte('created_at', since);
  let list = supabase
    .from('reports')
    .select('id, kind, message, email, device, status, created_at')
    .eq('project_id', project.id)
    .eq('status', status)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(200);
  if (filters.platform !== 'all') list = list.eq('device->>platform', filters.platform);
  const [listRes, ...counts] = await Promise.all([list, ...STATUSES.map(count)]);
  if (listRes.error) throw new Error(listRes.error.message);
  const reports = listRes.data ?? [];

  const tabHref = (s: string) => `/p/${slug}/feedback?${new URLSearchParams({ status: s, platform: filters.platform })}`;

  return (
    <>
      <PageHeader title={t('title')} description={t('description')}>
        <FilterBar base={`/p/${slug}/feedback`} filters={filters} showRange={false} />
      </PageHeader>
      <Card>
        <TabLinks label={t('statusLabel')} items={STATUSES.map((s, i) => ({ href: tabHref(s), label: t(`status.${s}`), count: counts[i]?.count ?? 0, active: s === status }))} />
        <Table
          minWidth={680}
          head={[t('table.kind'), t('table.message'), t('table.version'), t('table.from'), t('table.received')]}
          empty={t('table.empty', { status })}
        >
          {reports.map((r) => {
            const d = deviceOf(r.device);
            const href = `/p/${slug}/feedback/${encodeURIComponent(r.id)}`;
            return (
              <tr key={r.id} className={`cursor-pointer ${table.rowHover}`}>
                <td className="w-20"><Pill tone={kindTone(r.kind)}>{isKind(r.kind) ? t(`kind.${r.kind}`) : r.kind}</Pill></td>
                <td className="max-w-0 w-full">
                  <Link href={href} className="block truncate font-medium text-ink hover:text-accent-text">{r.message}</Link>
                </td>
                <td className="whitespace-nowrap font-mono text-label text-body-2">
                  {d.platform ? `${platformLabel(d.platform)} ` : ''}{d.version ?? '–'}
                </td>
                <td className="max-w-48 truncate text-muted">{r.email ?? t('table.anonymous')}</td>
                <td className="whitespace-nowrap text-muted">{ago(r.created_at, locale)}</td>
              </tr>
            );
          })}
        </Table>
        <CardFoot>
          {t('history', { days: entitlements.historyDays, plan: entitlements.planName })}
          {entitlements.historyDays < 365 ? <> {t.rich('historyMore', { link: (c) => <Link href={`/p/${slug}/billing`} className={textLink}>{c}</Link> })}</> : null}
        </CardFoot>
      </Card>
    </>
  );
}
