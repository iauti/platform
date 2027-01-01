import type { Metadata } from 'next';
import { Link } from '@/i18n/navigation';
import { historyWindow } from '@iauti/platform-billing';
import { Card, CardFoot, PageHeader, Pill, TabLinks, Table, table, textLink } from '@/components/ui';
import { FilterBar } from '@/components/filter-bar';
import { readFilters } from '@/lib/filters';
import { ago, platformLabel } from '@/lib/format';
import { accountFor } from '@/lib/account';
import { projectBySlug } from '@/lib/projects';
import { deviceOf, isStatus, kindTone, STATUSES } from '@/lib/reports';

export const metadata: Metadata = { title: 'Feedback' };

export default async function Inbox({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const search = await searchParams;
  const status = isStatus(search.status) ? search.status : 'new';
  const filters = readFilters(search);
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
      <PageHeader title="Feedback" description="Bug reports, ideas and questions sent from your apps. Replies reach the user in the app.">
        <FilterBar base={`/p/${slug}/feedback`} filters={filters} showRange={false} />
      </PageHeader>
      <Card>
        <TabLinks label="Status" items={STATUSES.map((s, i) => ({ href: tabHref(s), label: s, count: counts[i]?.count ?? 0, active: s === status }))} />
        <Table minWidth={680} head={['Kind', 'Message', 'Version', 'From', 'Received']} empty={`No ${status} reports.`}>
          {reports.map((r) => {
            const d = deviceOf(r.device);
            const href = `/p/${slug}/feedback/${encodeURIComponent(r.id)}`;
            return (
              <tr key={r.id} className={`cursor-pointer ${table.rowHover}`}>
                <td className="w-20"><Pill tone={kindTone(r.kind)}>{r.kind}</Pill></td>
                <td className="max-w-0 w-full">
                  <Link href={href} className="block truncate font-medium text-ink hover:text-accent-text">{r.message}</Link>
                </td>
                <td className="whitespace-nowrap font-mono text-label text-body-2">
                  {d.platform ? `${platformLabel(d.platform)} ` : ''}{d.version ?? '–'}
                </td>
                <td className="max-w-48 truncate text-muted">{r.email ?? 'anonymous'}</td>
                <td className="whitespace-nowrap text-muted">{ago(r.created_at)}</td>
              </tr>
            );
          })}
        </Table>
        <CardFoot>
          Showing the last {entitlements.historyDays} days ({entitlements.planName} plan).
          {entitlements.historyDays < 365 ? <> Pro and Studio keep a year: <Link href={`/p/${slug}/billing`} className={textLink}>see plans</Link>.</> : null}
        </CardFoot>
      </Card>
    </>
  );
}
