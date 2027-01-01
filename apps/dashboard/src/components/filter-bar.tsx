import { useTranslations } from 'next-intl';
import { SegmentedLinks } from './ui';
import type { Filters } from '@/lib/filters';

/** Time range and platform, kept in the URL so server components read them. */
export function FilterBar({ base, filters, showRange = true }: { base: string; filters: Filters; showRange?: boolean }) {
  const t = useTranslations('Common');
  const href = (patch: Partial<{ range: string; platform: string }>) => {
    const q = new URLSearchParams({ range: filters.range, platform: filters.platform, ...patch });
    return `${base}?${q}`;
  };
  return (
    <>
      {showRange ? (
        <SegmentedLinks
          label={t('timeRange')}
          value={filters.range}
          href={(range) => href({ range })}
          options={['24h', '7d', '30d', '90d'].map((v) => ({ value: v, label: v }))}
        />
      ) : null}
      <SegmentedLinks
        label={t('platform')}
        value={filters.platform}
        href={(platform) => href({ platform })}
        options={[
          { value: 'all', label: t('allPlatforms') },
          { value: 'ios', label: 'iOS' },
          { value: 'android', label: 'Android' },
        ]}
      />
    </>
  );
}
