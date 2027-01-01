import { chart } from '@iauti/platform-theme';
import { compareVersions } from './versions';
import { platformLabel } from './format';

export interface DailyRow { day: string; platform: string; app_version: string; installs: number }

export interface StackedSeries {
  days: string[];
  series: { key: string; label: string; color: string; values: number[] }[];
  /** Day index where a version first has installs, after the window's first day with any check-ins. */
  markers: { index: number; label: string; color: string }[];
}

// Newest version in the accent, then blue, then the rest of the theme's chart family.
const PALETTE: readonly string[] = chart.series;
const OTHER: string = chart.other;

/**
 * Builds a stacked series per version (per platform + version when both platforms are shown).
 * `otherLabel` names the series that sums the versions past `maxSeries` (pass a translated one).
 */
export function stackByVersion(
  rows: DailyRow[],
  from: string,
  to: string,
  withPlatform: boolean,
  maxSeries = 6,
  otherLabel: (count: number) => string = (n) => `${n} other`,
): StackedSeries {
  const days: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  const dayIndex = new Map(days.map((d, i) => [d, i]));
  const byKey = new Map<string, { platform: string; version: string; values: number[] }>();
  for (const r of rows) {
    const i = dayIndex.get(r.day.slice(0, 10));
    if (i === undefined) continue;
    const key = withPlatform ? `${r.platform}:${r.app_version}` : r.app_version;
    let s = byKey.get(key);
    if (!s) byKey.set(key, (s = { platform: r.platform, version: r.app_version, values: days.map(() => 0) }));
    s.values[i] = (s.values[i] ?? 0) + Number(r.installs);
  }
  const total = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const ranked = [...byKey.entries()].sort((a, b) => total(b[1].values) - total(a[1].values));
  const kept = ranked.slice(0, maxSeries);
  const rest = ranked.slice(maxSeries);
  // Oldest at the bottom of the stack, newest on top and in the accent colour.
  kept.sort((a, b) => a[1].platform.localeCompare(b[1].platform) || compareVersions(a[1].version, b[1].version));
  const newestFirst = [...kept].sort((a, b) => compareVersions(b[1].version, a[1].version));
  const colorOf = new Map(newestFirst.map(([k], i) => [k, PALETTE[i % PALETTE.length]!]));

  const series = kept.map(([key, s]) => ({
    key,
    label: withPlatform ? `${platformLabel(s.platform)} ${s.version}` : s.version,
    color: colorOf.get(key)!,
    values: s.values,
  }));
  if (rest.length) {
    series.unshift({
      key: 'other',
      label: otherLabel(rest.length),
      color: OTHER,
      values: days.map((_, i) => rest.reduce((sum, [, s]) => sum + (s.values[i] ?? 0), 0)),
    });
  }
  // A version that shows up on the first day the app has any check-ins in the window is not a new
  // release, only the start of the data (a new app, or a range that starts before its first check-in).
  const firstOf = (v: number[]) => v.findIndex((n) => n > 0);
  const starts = series.map((s) => firstOf(s.values)).filter((i) => i >= 0);
  const dataStart = starts.length ? Math.min(...starts) : 0;
  const markers = series
    .filter((s) => s.key !== 'other')
    .map((s) => ({ index: firstOf(s.values), label: s.label, color: s.color }))
    .filter((m) => m.index > dataStart)
    .sort((a, b) => a.index - b.index);
  return { days, series, markers };
}
