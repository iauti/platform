import { describe, expect, it } from 'vitest';
import { compareVersions, latestByPlatform, maxVersion } from '../src/lib/versions';
import { stackByVersion } from '../src/lib/series';
import { toCsv } from '../src/lib/csv';
import { storagePath } from '../src/lib/reports';
import { readFilters } from '../src/lib/filters';

describe('compareVersions (spec §4)', () => {
  it('compares cores numerically, missing parts are 0, leading v ignored', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('v2.0.0', '2.0.0')).toBe(0);
    expect(compareVersions('0.1.9', '0.2.0')).toBe(-1);
  });
  it('a pre-release is lower than the release', () => {
    expect(compareVersions('1.0.0-beta', '1.0.0')).toBe(-1);
    expect(compareVersions('1.0.0-alpha', '1.0.0-beta')).toBe(-1);
  });
  it('maxVersion picks the newest', () => {
    expect(maxVersion(['0.9.0', '0.10.0', '0.2.0'])).toBe('0.10.0');
  });
});

describe('latestByPlatform', () => {
  it('prefers the manifest latest, falls back to the newest seen', () => {
    const manifest = { platforms: { ios: { latest: '0.2.0', minimum: '0.1.0' } } };
    const seen = [
      { platform: 'ios', app_version: '0.3.0' },
      { platform: 'android', app_version: '1.0.0' },
      { platform: 'android', app_version: '1.1.0' },
    ];
    expect(latestByPlatform(manifest, seen)).toEqual({
      ios: { version: '0.2.0', fromManifest: true },
      android: { version: '1.1.0', fromManifest: false },
    });
  });
});

describe('stackByVersion', () => {
  const rows = [
    { day: '2026-12-01', platform: 'ios', app_version: '0.1.0', installs: 5 },
    { day: '2026-12-02', platform: 'ios', app_version: '0.1.0', installs: 4 },
    { day: '2026-12-02', platform: 'ios', app_version: '0.2.0', installs: 2 },
    { day: '2026-12-03', platform: 'ios', app_version: '0.2.0', installs: 6 },
  ];
  it('fills every day and marks the first day a version appears', () => {
    const s = stackByVersion(rows, '2026-12-01', '2026-12-03', false);
    expect(s.days).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(s.series.map((x) => [x.label, x.values])).toEqual([
      ['0.1.0', [5, 4, 0]],
      ['0.2.0', [0, 2, 6]],
    ]);
    expect(s.markers.map((m) => [m.label, m.index])).toEqual([['0.2.0', 1]]);
  });
  it('marks nothing on the first day the app has check-ins, which is the start of the data', () => {
    const late = [
      { day: '2026-12-02', platform: 'ios', app_version: '0.1.0', installs: 3 },
      { day: '2026-12-02', platform: 'android', app_version: '0.3.0', installs: 2 },
      { day: '2026-12-03', platform: 'android', app_version: '0.4.0', installs: 1 },
      { day: '2026-12-03', platform: 'ios', app_version: '0.2.0', installs: 1 },
    ];
    const s = stackByVersion(late, '2026-12-01', '2026-12-03', true);
    expect(s.markers.map((m) => [m.label, m.index])).toEqual([['Android 0.4.0', 2], ['iOS 0.2.0', 2]]);
  });
  it('folds the smallest versions into "other"', () => {
    const s = stackByVersion(rows, '2026-12-01', '2026-12-03', true, 1);
    expect(s.series.map((x) => x.key)).toEqual(['other', 'ios:0.1.0']);
    expect(s.series[0]!.values).toEqual([0, 2, 6]);
    expect(s.series[0]!.label).toBe('1 other');
    // The page passes the label in its language.
    expect(stackByVersion(rows, '2026-12-01', '2026-12-03', true, 1, (n) => `${n} weitere`).series[0]!.label).toBe('1 weitere');
  });
});

describe('toCsv', () => {
  it('quotes commas and quotes, and defuses formula cells', () => {
    const csv = toCsv(['a', 'b'], [{ a: 'x,y', b: '=HYPERLINK("e")' }, { a: null, b: 3 }]);
    expect(csv).toBe('a,b\r\n"x,y","\'=HYPERLINK(""e"")"\r\n,3\r\n');
  });
});

describe('small readers', () => {
  it('storagePath strips the bucket prefix', () => {
    expect(storagePath('storage://appops-attachments/p/r/0-shot.png')).toBe('p/r/0-shot.png');
    expect(storagePath('https://example.com/x.png')).toBeNull();
  });
  it('readFilters falls back to 30d / all', () => {
    expect(readFilters({ range: 'nope', platform: 'web' })).toEqual({ range: '30d', days: 30, platform: 'all' });
    expect(readFilters({ range: '24h', platform: 'ios' })).toEqual({ range: '24h', days: 1, platform: 'ios' });
  });
});
