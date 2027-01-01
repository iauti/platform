import { getLocale, getTranslations } from 'next-intl/server';
import { historyWindow } from '@iauti/platform-billing';
import { getPathname } from '@/i18n/navigation';
import { Card, CardBody, CardFoot, Code, Notice, PageHeader, Pill, Stat, Table, buttonClass, table } from '@/components/ui';
import { FilterBar } from '@/components/filter-bar';
import { StackedArea } from '@/components/stacked-area';
import { matchesPlatform, readFilters } from '@/lib/filters';
import { ago, num, pct, platformLabel } from '@/lib/format';
import { accountFor } from '@/lib/account';
import { projectBySlug } from '@/lib/projects';
import { stackByVersion } from '@/lib/series';
import { compareVersions, latestByPlatform, manifestPlatforms } from '@/lib/versions';

export async function generateMetadata() {
  const t = await getTranslations('Versions');
  return { title: t('title') };
}

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function Versions({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Search }) {
  const { slug } = await params;
  const asked = readFilters(await searchParams);
  const [t, locale] = await Promise.all([getTranslations('Versions'), getLocale()]);
  const { supabase, project } = await projectBySlug(slug);
  // The plan's history caps the range (Free: 30 days, so 90d shows 30).
  const { entitlements } = await accountFor(supabase, project.account_id);
  const history = historyWindow(entitlements, asked.days);
  const filters = { ...asked, days: history.days };
  // The chart needs at least a week to show a shape; the tiles and table use the chosen range.
  const chartDays = Math.min(Math.max(filters.days, 7), entitlements.historyDays);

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
    .map((p) => `${platformLabel(p)} ${num(rows.filter((r) => r.platform === p).reduce((s, r) => s + Number(r.installs), 0), locale)}`)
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
    6,
    (count) => t('chart.other', { count }),
  );
  const query = new URLSearchParams({ range: filters.range, platform: filters.platform });

  return (
    <>
      <PageHeader title={t('title')} description={t('description')}>
        <FilterBar base={`/p/${slug}`} filters={filters} />
      </PageHeader>
      {history.clamped ? (
        <Notice tone="info" className="mb-6">
          {t('historyClamped', { plan: entitlements.planName, historyDays: entitlements.historyDays, days: history.days })}
        </Notice>
      ) : null}

      <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
        <Stat label={t('stats.active', { range: filters.range })} value={num(total, locale)} sub={perPlatform || t('stats.noCheckIns')} />
        <Stat label={t('stats.onLatest')} value={pct(onLatest, total, locale)} sub={latestLine ? t('stats.latestLine', { versions: latestLine }) : t('stats.noLatest')} />
        <Stat label={t('stats.told')} value={num(required, locale)} tone={required ? 'danger' : 'neutral'} sub={t('stats.belowMinimum', { count: num(belowMinimum, locale) })} />
        <Stat label={t('stats.recommended')} value={num(recommended, locale)} tone={recommended ? 'warn' : 'neutral'} sub={t('stats.recommendedSub')} />
        <Stat label={t('stats.identified')} value={num(identified, locale)} sub={t('stats.withPush', { count: num(withPush, locale) })} />
      </div>

      <Card className="mb-6" title={t('chart.title', { days: chartDays })}>
        <CardBody>
          <StackedArea data={chart} />
          <p className="mt-4 text-label text-muted">
            {t('chart.note')}
          </p>
        </CardBody>
      </Card>

      <Card
        title={t('table.title')}
        actions={
          // A download from a route handler, so a plain link (to the route in this language).
          <a className={buttonClass('secondary', 'sm')} href={`${getPathname({ locale, href: `/p/${slug}/export` })}?${query}`} download>
            {t('table.export')}
          </a>
        }
      >
        <Table
          head={[t('table.platform'), t('table.version'), t('table.installs'), t('table.share'), t('table.identified'), t('table.withPush'), t('table.recommended'), t('table.required'), t('table.lastSeen')]}
          empty={t('table.empty')}
        >
          {rows.map((r) => (
            <tr key={`${r.platform}:${r.app_version}`} className={`tabular-nums ${table.rowHover}`}>
              <td className="text-body-2">{platformLabel(r.platform)}</td>
              <td className="whitespace-nowrap">
                <span className="font-bold text-ink tabular-nums">{r.app_version}</span>{' '}
                {latest[r.platform]?.version === r.app_version ? <Pill tone="success" dot>{t('table.latest')}</Pill> : null}
                {belowMin(r) ? <Pill tone="danger" dot>{t('table.belowMinimum')}</Pill> : null}
              </td>
              <td>{num(Number(r.installs), locale)}</td>
              <td>
                <div className="flex items-center gap-2.5">
                  <div className="h-2 w-20 shrink-0 rounded-full bg-track" aria-hidden>
                    <div className={`h-2 rounded-full ${isLatest(r) ? 'bg-accent' : belowMin(r) ? 'bg-chart-other' : 'bg-secondary'}`} style={{ width: `${total ? (Number(r.installs) / total) * 100 : 0}%` }} />
                  </div>
                  {pct(Number(r.installs), total, locale)}
                </div>
              </td>
              <td>{num(Number(r.identified), locale)}</td>
              <td>{num(Number(r.with_push), locale)}</td>
              <td className={Number(r.recommended) ? 'font-semibold text-warn-fg' : ''}>{num(Number(r.recommended), locale)}</td>
              <td className={Number(r.required) ? 'font-semibold text-danger-fg' : ''}>{num(Number(r.required), locale)}</td>
              <td className="whitespace-nowrap text-muted">{ago(r.last_seen_at, locale)}</td>
            </tr>
          ))}
        </Table>
        {Object.values(latest).some((l) => !l.fromManifest) ? (
          <CardFoot>{t.rich('table.fallbackLatest', { code: (c) => <Code>{c}</Code> })}</CardFoot>
        ) : null}
      </Card>
    </>
  );
}
