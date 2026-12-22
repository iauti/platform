// How long a manifest may be reused without asking (pure, so it is tested with the SDK plugins).
//
// The response used to say `public, max-age=60, stale-while-revalidate=600`: the Supabase gateway
// does not cache it (cf-cache-status: DYNAMIC), but the app's HTTP cache (URLSession on iOS,
// OkHttp's cache on Android, the browser) served the stored copy for a minute without a request,
// so a published change took 60–70 s to reach a phone that came to the foreground.
//
// Now: reuse for 5 s at most (start and the first foreground event right after it share one
// request), then revalidate with the ETag. A 304 is a few bytes, so this stays cheap. `private`
// keeps shared caches out (the key is a header, not part of the URL).
export const MANIFEST_CACHE_CONTROL = 'private, max-age=5, must-revalidate';

export function manifestHeaders(revision: number): Record<string, string> {
  return { etag: `"r${revision}"`, 'cache-control': MANIFEST_CACHE_CONTROL, vary: 'x-platform-key, x-appops-key' };
}

/** `If-None-Match` matches the current revision. The gateway may weaken the ETag (W/"r3"). */
export function notModified(ifNoneMatch: string | null, revision: number): boolean {
  const etag = `"r${revision}"`;
  return (ifNoneMatch ?? '')
    .split(',')
    .map((t) => t.trim().replace(/^W\//, ''))
    .some((t) => t === etag || t === '*');
}
