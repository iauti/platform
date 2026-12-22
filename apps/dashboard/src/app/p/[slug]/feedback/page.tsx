import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, Chip, PageHeader, Table } from '@/components/ui';
import { FilterBar } from '@/components/filter-bar';
import { readFilters } from '@/lib/filters';
import { ago, platformLabel } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { deviceOf, isStatus, kindTone, STATUSES } from '@/lib/reports';

export const metadata: Metadata = { title: 'Feedback' };

export default async function Inbox({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  const search = await searchParams;
  const status = isStatus(search.status) ? search.status : 'new';
  const filters = readFilters(search);
  const { supabase, project } = await projectBySlug(slug);

  const count = (s: string) =>
    supabase.from('reports').select('id', { count: 'exact', head: true }).eq('project_id', project.id).eq('status', s);
  let list = supabase
    .from('reports')
    .select('id, kind, message, email, device, status, created_at')
    .eq('project_id', project.id)
    .eq('status', status)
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
        <div className="flex gap-1 border-b border-line px-2">
          {STATUSES.map((s, i) => (
            <Link
              key={s}
              href={tabHref(s)}
              className={`-mb-px border-b-2 px-3 py-2.5 capitalize ${s === status ? 'border-accent font-medium text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
            >
              {s} <span className="ml-1 text-xs text-gray-400 tabular-nums">{counts[i]?.count ?? 0}</span>
            </Link>
          ))}
        </div>
        <Table head={['Kind', 'Message', 'Version', 'From', 'Received']} empty={`No ${status} reports.`}>
          {reports.map((r) => {
            const d = deviceOf(r.device);
            const href = `/p/${slug}/feedback/${encodeURIComponent(r.id)}`;
            return (
              <tr key={r.id} className="cursor-pointer hover:bg-gray-50">
                <td className="w-20"><Chip tone={kindTone(r.kind)}>{r.kind}</Chip></td>
                <td className="max-w-0 w-full">
                  <Link href={href} className="block truncate text-gray-900 hover:text-accent">{r.message}</Link>
                </td>
                <td className="whitespace-nowrap font-mono text-xs text-gray-600">
                  {d.platform ? `${platformLabel(d.platform)} ` : ''}{d.version ?? '–'}
                </td>
                <td className="max-w-48 truncate text-gray-500">{r.email ?? 'anonymous'}</td>
                <td className="whitespace-nowrap text-gray-500">{ago(r.created_at)}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
