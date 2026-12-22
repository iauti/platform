import { SegmentedLinks } from './ui';
import type { Filters } from '@/lib/filters';

/** Time range and platform, kept in the URL so server components read them. */
export function FilterBar({ base, filters, showRange = true }: { base: string; filters: Filters; showRange?: boolean }) {
  const href = (patch: Partial<{ range: string; platform: string }>) => {
    const q = new URLSearchParams({ range: filters.range, platform: filters.platform, ...patch });
    return `${base}?${q}`;
  };
  return (
    <>
      {showRange ? (
        <SegmentedLinks
          label="Time range"
          value={filters.range}
          href={(range) => href({ range })}
          options={['24h', '7d', '30d', '90d'].map((v) => ({ value: v, label: v }))}
        />
      ) : null}
      <SegmentedLinks
        label="Platform"
        value={filters.platform}
        href={(platform) => href({ platform })}
        options={[
          { value: 'all', label: 'All' },
          { value: 'ios', label: 'iOS' },
          { value: 'android', label: 'Android' },
        ]}
      />
    </>
  );
}
