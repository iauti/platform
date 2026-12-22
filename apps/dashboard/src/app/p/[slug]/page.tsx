import type { Metadata } from 'next';
import { Card, Chip, PageHeader, Table, Tile, buttonGhost } from '@/components/ui';
import { FilterBar } from '@/components/filter-bar';
import { StackedArea } from '@/components/stacked-area';
import { matchesPlatform, readFilters } from '@/lib/filters';
import { ago, num, pct, platformLabel } from '@/lib/format';
import { projectBySlug } from '@/lib/projects';
import { stackByVersion } from '@/lib/series';
import { compareVersions, latestByPlatform, manifestPlatforms } from '@/lib/versions';

export const metadata: Metadata = { title: 'Versions' };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function Versions({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Search }) {
  const { slug } = await params;
  const filters = readFilters(await searchParams);
  const { supabase, project } = await projectBySlug(slug);
  // The chart needs at least a week to show a shape; the tiles and table use the chosen range.
  const chartDays = Math.max(filters.days, 7);

  const [breakdownRes, dailyRes, manifestRes] = await Promise.all([
    supabase.rpc('version_breakdown', { p_project: project.id, p_days: filters.days }),
    supabase.rpc('daily_active', { p_project: project.id, p_days: chartDays }),
    supabase.from('manifests').select('manifest, revision').eq('project_id', project.id).maybeSingle(),
  ]);
  const error = breakdownRes.error ?? dailyRes.error ?? manifestRes.error;
  if (error) throw new Error(error.message);

  const manifest = manifestRes.data?.manifest;
  const all = breakdownRes.data ?? [];
  const latest = latestByPlatform(manifest, all);
  const minimums = manifestPlatforms(manifest);
  const rows = all
    .filter((r) => matchesPlatform(filters.platform, r.platform))
    .sort((a, b) => a.platform.localeCompare(b.platform) || compareVersions(b.app_version, a.app_version));

  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + f(r), 0);
  const total = sum((r) => Number(r.installs));
  const isLatest = (r: (typeof rows)[number]) => {
    const l = latest[r.platform]?.version;
    return !l || compareVersions(r.app_version, l) >= 0;
  };
  const belowMin = (r: (typeof rows)[number]) => {
    const m = minimums[r.platform]?.minimum;
    return Boolean(m && compareVersions(r.app_version, m) < 0);
  };
  const onLatest = sum((r) => (isLatest(r) ? Number(r.installs) : 0));
  const required = sum((r) => Number(r.required));
  const recommended = sum((r) => Number(r.recommended));
  const identified = sum((r) => Number(r.identified));
  const withPush = sum((r) => Number(r.with_push));
  const belowMinimum = sum((r) => (belowMin(r) ? Number(r.installs) : 0));

  const platforms = [...new Set(rows.map((r) => r.platform))];
  const perPlatform = platforms
    .map((p) => `${platformLabel(p)} ${num(rows.filter((r) => r.platform === p).reduce((s, r) => s + Number(r.installs), 0))}`)
    .join(' · ');
  const latestLine = platforms
    .filter((p) => latest[p])
    .map((p) => `${platformLabel(p)} ${latest[p]!.version}${latest[p]!.fromManifest ? '' : '*'}`)
    .join(' · ');

  const today = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - (chartDays - 1) * 86_400_000).toISOString().slice(0, 10);
  const chart = stackByVersion(
    (dailyRes.data ?? []).filter((r) => matchesPlatform(filters.platform, r.platform)),
    from,
    today,
    filters.platform === 'all',
  );
  const query = new URLSearchParams({ range: filters.range, platform: filters.platform });

  return (
    <>
      <PageHeader title="Versions" description="Which app versions your installs run, and how many are behind.">
        <FilterBar base={`/p/${slug}`} filters={filters} />
      </PageHeader>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label={`Active installs (${filters.range})`} value={num(total)} sub={perPlatform || 'no check-ins yet'} />
        <Tile label="On latest version" value={pct(onLatest, total)} sub={latestLine ? `latest: ${latestLine}` : 'no latest set'} />
        <Tile label="Told to update" value={num(required)} tone={required ? 'bad' : 'default'} sub={`${num(belowMinimum)} below minimum version`} />
        <Tile label="Update recommended" value={num(recommended)} tone={recommended ? 'warn' : 'default'} sub="recommended, not installed yet" />
        <Tile label="Identified installs" value={num(identified)} sub={`${num(withPush)} with a push token`} />
      </div>

      <Card className="mb-6" title={`Daily active installs by version · last ${chartDays} days`}>
        <div className="px-4 pt-4 pb-3">
          <StackedArea data={chart} />
          <p className="mt-3 text-xs text-gray-400">
            Counted by each install&apos;s current version over the days it was active; dashed lines mark the first day a version has installs.
          </p>
        </div>
      </Card>

      <Card
        title="Versions in use"
        actions={
          <a className={buttonGhost} href={`/p/${slug}/export?${query}`} download>
            Export outdated installs (CSV)
          </a>
        }
      >
        <Table
          head={['Platform', 'Version', 'Installs', 'Share', 'Identified', 'With push', 'Recommended', 'Required', 'Last seen']}
          empty="No installs checked in during this range."
        >
          {rows.map((r) => (
            <tr key={`${r.platform}:${r.app_version}`} className="tabular-nums hover:bg-gray-50">
              <td>{platformLabel(r.platform)}</td>
              <td className="font-mono">
                {r.app_version}{' '}
                {latest[r.platform]?.version === r.app_version ? <Chip tone="green">latest</Chip> : null}
                {belowMin(r) ? <Chip tone="red">below minimum</Chip> : null}
              </td>
              <td>{num(Number(r.installs))}</td>
              <td>{pct(Number(r.installs), total)}</td>
              <td>{num(Number(r.identified))}</td>
              <td>{num(Number(r.with_push))}</td>
              <td className={Number(r.recommended) ? 'text-amber-700' : ''}>{num(Number(r.recommended))}</td>
              <td className={Number(r.required) ? 'text-red-700' : ''}>{num(Number(r.required))}</td>
              <td className="text-gray-500">{ago(r.last_seen_at)}</td>
            </tr>
          ))}
        </Table>
        {Object.values(latest).some((l) => !l.fromManifest) ? (
          <p className="border-t border-line px-4 py-2 text-xs text-gray-400">* no <code>latest</code> in the manifest for this platform; using the newest version seen.</p>
        ) : null}
      </Card>
    </>
  );
}
