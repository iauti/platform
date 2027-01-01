import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeEntities, findApps, lookupPlay, parseItunes, parsePlayPage, parseQuery, slugify } from '../src/lib/stores';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const itunesSearch = JSON.parse(fixture('itunes-search-spotify.json'));
const playPage = fixture('play-spotify.html');

describe('parseQuery', () => {
  it('reads App Store links with and without a country', () => {
    expect(parseQuery('https://apps.apple.com/at/app/suitcase/id6836793095')).toEqual({ kind: 'appleId', id: '6836793095', country: 'at' });
    expect(parseQuery('apps.apple.com/app/id6836793095?l=de')).toEqual({ kind: 'appleId', id: '6836793095' });
    expect(parseQuery('https://itunes.apple.com/us/app/id324684580?mt=8')).toEqual({ kind: 'appleId', id: '324684580', country: 'us' });
  });
  it('reads Play links, ids and bundle ids', () => {
    expect(parseQuery('https://play.google.com/store/apps/details?id=com.spotify.music&hl=de')).toEqual({ kind: 'playPackage', id: 'com.spotify.music' });
    expect(parseQuery('id6836793095')).toEqual({ kind: 'appleId', id: '6836793095' });
    expect(parseQuery(' 324684580 ')).toEqual({ kind: 'appleId', id: '324684580' });
    expect(parseQuery('com.whisperbrain.app')).toEqual({ kind: 'bundle', id: 'com.whisperbrain.app' });
  });
  it('anything else is a name search', () => {
    expect(parseQuery('Spotify')).toEqual({ kind: 'term', term: 'Spotify' });
    expect(parseQuery('Mr. Robot game')).toEqual({ kind: 'term', term: 'Mr. Robot game' });
    expect(parseQuery('https://example.com/my-app')).toEqual({ kind: 'term', term: 'https://example.com/my-app' });
    expect(parseQuery('   ')).toEqual({ kind: 'empty' });
  });
});

describe('parseItunes', () => {
  it('maps search results to store apps', () => {
    const apps = parseItunes(itunesSearch);
    expect(apps).toHaveLength(2);
    expect(apps[0]).toEqual({
      platform: 'ios',
      name: 'Spotify: Music and Podcasts',
      developer: 'Spotify',
      bundleId: 'com.spotify.client',
      storeId: '324684580',
      storeUrl: 'https://apps.apple.com/app/id324684580',
      icon: expect.stringMatching(/^https:\/\/is\d-ssl\.mzstatic\.com\/.+100x100bb\.jpg$/),
      version: '9.2.10',
      minimumOs: '16.1',
    });
  });
  it('skips non-apps and malformed rows', () => {
    expect(parseItunes({ results: [{ kind: 'song', trackId: 1, trackName: 'x', bundleId: 'a.b' }, { trackName: 'no id' }, null] })).toEqual([]);
    expect(parseItunes('nope')).toEqual([]);
    expect(parseItunes({})).toEqual([]);
  });
});

describe('parsePlayPage', () => {
  it('reads name, icon and developer from JSON-LD', () => {
    expect(parsePlayPage(playPage, 'com.spotify.music')).toEqual({
      platform: 'android',
      name: 'Spotify: Music and Podcasts',
      developer: 'Spotify AB',
      bundleId: 'com.spotify.music',
      storeUrl: 'https://play.google.com/store/apps/details?id=com.spotify.music',
      icon: expect.stringMatching(/^https:\/\/play-lh\.googleusercontent\.com\//),
    });
  });
  it('falls back to meta tags when JSON-LD is missing or broken', () => {
    const html = playPage.replace(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/, '<script type="application/ld+json">{oops</script>');
    const app = parsePlayPage(html, 'com.spotify.music');
    expect(app?.name).toBe('Spotify: Music and Podcasts');
    expect(app?.icon).toMatch(/^https:\/\/play-lh\.googleusercontent\.com\/.+=s0-br30$/);
    expect(app?.developer).toBeUndefined();
  });
  it('null for a page without an app', () => {
    expect(parsePlayPage('<html><head><title>Not found</title></head></html>', 'a.b')).toBeNull();
  });
  it('decodes entities in meta tags', () => {
    expect(decodeEntities('Tom &amp; Jerry&#39;s &#x2013; &quot;go&quot;')).toBe('Tom & Jerry\'s – "go"');
  });
});

describe('slugify', () => {
  it('keeps the part before a subtitle', () => {
    expect(slugify('Spotify: Music and Podcasts')).toBe('spotify');
    expect(slugify('Rise & Shame – Friend Alarm')).toBe('rise-and-shame');
    expect(slugify('Ça va?')).toBe('ca-va');
    expect(slugify('X')).toBe('x-app');
    expect(slugify('日本')).toBe('');
    expect(slugify('a'.repeat(80))).toHaveLength(63);
  });
});

type Call = { url: string; init?: RequestInit };
function fakeFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const fetcher = async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init ? { init } : {}) });
    const hit = Object.keys(routes).find((k) => url.startsWith(k));
    if (!hit) throw new Error(`unexpected ${url}`);
    return routes[hit]!();
  };
  return { fetcher, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('findApps', () => {
  it('searches the App Store by name, in the chosen country, and says Play needs an id', async () => {
    const { fetcher, calls } = fakeFetch({ 'https://itunes.apple.com/search': () => json(itunesSearch) });
    const r = await findApps('Spotify', { fetch: fetcher, country: 'at', limit: 5 });
    expect(r.ok && r.apps.map((a) => a.bundleId)).toEqual(['com.spotify.client', expect.any(String)]);
    expect(calls[0]!.url).toBe('https://itunes.apple.com/search?entity=software&term=Spotify&country=at&limit=5');
    expect(r.ok && r.notes).toEqual([{ kind: 'playNoSearch' }]);
  });
  it('asks both stores for a bundle id; one failing still returns the other', async () => {
    const { fetcher, calls } = fakeFetch({
      'https://itunes.apple.com/lookup': () => json({ resultCount: 0, results: [] }),
      'https://play.google.com/': () => new Response(playPage, { status: 200 }),
    });
    const r = await findApps('com.spotify.music', { fetch: fetcher });
    expect(calls.map((c) => c.url)).toEqual([
      'https://itunes.apple.com/lookup?bundleId=com.spotify.music&country=us',
      'https://play.google.com/store/apps/details?id=com.spotify.music&hl=en&gl=US',
    ]);
    expect(r).toEqual({ ok: true, apps: [expect.objectContaining({ platform: 'android', name: 'Spotify: Music and Podcasts' })], notes: [] });
  });
  it('reports timeouts and errors as notes, not failures', async () => {
    const timeout = Object.assign(new Error('The operation timed out.'), { name: 'TimeoutError' });
    const { fetcher } = fakeFetch({
      'https://itunes.apple.com/lookup': () => { throw timeout; },
      'https://play.google.com/': () => new Response('busy', { status: 503 }),
    });
    const r = await findApps('com.example.app', { fetch: fetcher });
    expect(r.ok).toBe(true);
    expect(r.ok && r.apps).toEqual([]);
    expect(r.ok && r.notes).toEqual(expect.arrayContaining([
      { kind: 'failed', store: 'App Store', reason: 'timeout' },
      { kind: 'failed', store: 'Google Play', reason: 503 },
    ]));
  });
  it('a Play 404 is "not there", not an error', async () => {
    const { fetcher } = fakeFetch({ 'https://play.google.com/': () => new Response('', { status: 404 }) });
    expect(await lookupPlay(fetcher, 'com.nope.app')).toBeNull();
    const r = await findApps('https://play.google.com/store/apps/details?id=com.nope.app', { fetch: fetcher });
    expect(r).toEqual({ ok: true, apps: [], notes: [] });
  });
  it('looks App Store links up in their own country; ignores a bad country', async () => {
    const { fetcher, calls } = fakeFetch({ 'https://itunes.apple.com/lookup': () => json(itunesSearch) });
    await findApps('https://apps.apple.com/de/app/x/id324684580', { fetch: fetcher, country: 'us' });
    await findApps('324684580', { fetch: fetcher, country: 'usa' });
    expect(calls.map((c) => c.url)).toEqual(['https://itunes.apple.com/lookup?id=324684580&country=de', 'https://itunes.apple.com/lookup?id=324684580&country=us']);
  });
  it('sends nothing but the query: no cookies or auth headers', async () => {
    const { fetcher, calls } = fakeFetch({ 'https://itunes.apple.com/': () => json({ results: [] }) });
    await findApps('Suitcase', { fetch: fetcher });
    const headers = new Headers(calls[0]!.init?.headers);
    expect([...headers.keys()].sort()).toEqual(['accept', 'user-agent']);
    expect(calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);
  });
  it('rejects an empty query', async () => {
    expect(await findApps('  ')).toEqual({ ok: false, error: 'empty' });
  });
});
