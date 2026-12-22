export const RANGES = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 } as const;
export type Range = keyof typeof RANGES;
export const PLATFORMS = ['all', 'ios', 'android'] as const;
export type PlatformFilter = (typeof PLATFORMS)[number];

export interface Filters {
  range: Range;
  days: number;
  platform: PlatformFilter;
}

type Search = Record<string, string | string[] | undefined>;

export function readFilters(search: Search): Filters {
  const r = typeof search.range === 'string' && search.range in RANGES ? (search.range as Range) : '30d';
  const p =
    typeof search.platform === 'string' && (PLATFORMS as readonly string[]).includes(search.platform)
      ? (search.platform as PlatformFilter)
      : 'all';
  return { range: r, days: RANGES[r], platform: p };
}

export function matchesPlatform(filter: PlatformFilter, platform: string) {
  return filter === 'all' || filter === platform;
}
