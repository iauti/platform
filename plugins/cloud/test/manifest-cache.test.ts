import { describe, expect, it } from 'vitest';
import {
  MANIFEST_CACHE_CONTROL,
  manifestHeaders,
  notModified,
} from '../../../server/supabase/functions/platform-api/manifest-cache';

describe('platform-api manifest caching', () => {
  it('lets HTTP caches reuse a manifest for seconds, not a minute', () => {
    const maxAge = Number(/max-age=(\d+)/.exec(MANIFEST_CACHE_CONTROL)?.[1]);
    expect(maxAge).toBeLessThanOrEqual(5);
    expect(MANIFEST_CACHE_CONTROL).not.toMatch(/stale-while-revalidate|public/);
    expect(manifestHeaders(16)).toMatchObject({ etag: '"r16"', 'cache-control': MANIFEST_CACHE_CONTROL });
  });

  it('answers 304 for the current revision, also with a weakened ETag', () => {
    expect(notModified('"r16"', 16)).toBe(true);
    expect(notModified('W/"r16"', 16)).toBe(true);
    expect(notModified('"r15", W/"r16"', 16)).toBe(true);
    expect(notModified('"r15"', 16)).toBe(false);
    expect(notModified(null, 16)).toBe(false);
  });
});
