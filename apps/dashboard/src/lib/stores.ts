/**
 * Finding an app in the stores for the "Add an app" wizard.
 *
 * Apple: the public iTunes Search API (search by name, look up by App Store id or bundle id).
 * Google Play: no public API, so look up by package name only, by reading the public details
 * page's meta tags and JSON-LD. Nothing about the signed-in user is sent: only what they typed.
 *
 * Pure parsing lives here and is tested with fixtures; `findApps` takes `fetch` so tests can
 * replace the network.
 */

export type StorePlatform = 'ios' | 'android';

export interface StoreApp {
  platform: StorePlatform;
  name: string;
  developer?: string;
  icon?: string;
  /** iOS bundle id or Android package name. */
  bundleId: string;
  /** App Store numeric id (iOS only). */
  storeId?: string;
  storeUrl: string;
  version?: string;
  minimumOs?: string;
}

/**
 * A remark next to the results, worded by the wizard (`NewApp.find.notes`): a store that failed
 * (`reason` is 'timeout' or the HTTP status), or that Google Play cannot search by name.
 */
export type FindNote = { kind: 'failed'; store: 'App Store' | 'Google Play'; reason: 'timeout' | number | string } | { kind: 'playNoSearch' };

/** Why there are no results: `NewApp.find.errors.<error>`. */
export type FindError = 'empty' | 'tooLong' | 'signIn' | 'noAnswer';

export type FindResult = { ok: true; apps: StoreApp[]; notes: FindNote[] } | { ok: false; error: FindError };

/** A store's non-OK answer; `status` is what the note shows. */
class StoreError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

export type Query =
  | { kind: 'appleId'; id: string; country?: string }
  | { kind: 'bundle'; id: string }
  | { kind: 'playPackage'; id: string }
  | { kind: 'term'; term: string }
  | { kind: 'empty' };

export const BUNDLE_RE = /^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/;
const COUNTRY_RE = /^[a-z]{2}$/;

/** What the user typed: an App Store or Play URL, an App Store id, a bundle id, or a name. */
export function parseQuery(raw: string): Query {
  const text = raw.trim();
  if (!text) return { kind: 'empty' };
  if (/^https?:\/\//i.test(text) || /^(apps|itunes)\.apple\.com\//i.test(text) || /^play\.google\.com\//i.test(text)) {
    let url: URL | null = null;
    try {
      url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    } catch {
      url = null;
    }
    if (url) {
      const host = url.hostname.toLowerCase();
      if (host === 'apps.apple.com' || host === 'itunes.apple.com') {
        const id = url.pathname.match(/\/id(\d{6,12})(?:\/|$)/)?.[1] ?? url.searchParams.get('id')?.match(/^\d{6,12}$/)?.[0];
        const country = url.pathname.split('/')[1]?.toLowerCase();
        if (id) return { kind: 'appleId', id, ...(country && COUNTRY_RE.test(country) ? { country } : {}) };
      }
      if (host === 'play.google.com') {
        const id = url.searchParams.get('id');
        if (id && BUNDLE_RE.test(id)) return { kind: 'playPackage', id };
      }
    }
    return { kind: 'term', term: text };
  }
  const id = text.replace(/^id/i, '');
  if (/^\d{6,12}$/.test(id)) return { kind: 'appleId', id };
  if (BUNDLE_RE.test(text)) return { kind: 'bundle', id: text };
  return { kind: 'term', term: text };
}

interface ItunesResult {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  bundleId?: string;
  sellerName?: string;
  artistName?: string;
  version?: string;
  minimumOsVersion?: string;
  artworkUrl100?: string;
  artworkUrl512?: string;
  artworkUrl60?: string;
}

/** Apps from an iTunes Search / Lookup response. Skips anything that is not an app. */
export function parseItunes(body: unknown): StoreApp[] {
  const results = (body as { results?: unknown })?.results;
  if (!Array.isArray(results)) return [];
  const apps: StoreApp[] = [];
  for (const r of results as ItunesResult[]) {
    if (!r || typeof r !== 'object') continue;
    if (r.kind && r.kind !== 'software' && r.kind !== 'mac-software') continue;
    if (typeof r.trackId !== 'number' || !r.trackName || !r.bundleId) continue;
    const id = String(r.trackId);
    apps.push({
      platform: 'ios',
      name: r.trackName,
      bundleId: r.bundleId,
      storeId: id,
      storeUrl: `https://apps.apple.com/app/id${id}`,
      ...((r.sellerName ?? r.artistName) ? { developer: r.sellerName ?? r.artistName } : {}),
      ...((r.artworkUrl100 ?? r.artworkUrl512 ?? r.artworkUrl60) ? { icon: r.artworkUrl100 ?? r.artworkUrl512 ?? r.artworkUrl60 } : {}),
      ...(r.version ? { version: r.version } : {}),
      ...(r.minimumOsVersion ? { minimumOs: r.minimumOsVersion } : {}),
    });
  }
  return apps;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function metaContent(html: string, property: string): string | undefined {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attr = (name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
    const key = attr('property') ?? attr('name') ?? attr('itemprop');
    const k = key?.[2] ?? key?.[3];
    if (k?.toLowerCase() !== property.toLowerCase()) continue;
    const c = attr('content');
    const v = c?.[2] ?? c?.[3];
    if (v) return decodeEntities(v).trim();
  }
  return undefined;
}

/** The app's name, icon and developer from a Google Play details page (JSON-LD, then meta tags). */
export function parsePlayPage(html: string, pkg: string): StoreApp | null {
  let name: string | undefined;
  let icon: string | undefined;
  let developer: string | undefined;
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]!) as Record<string, unknown>;
      const items = Array.isArray(data) ? data : [data];
      const app = items.find((x) => x && typeof x === 'object' && /SoftwareApplication|MobileApplication/.test(String((x as Record<string, unknown>)['@type'])));
      if (!app) continue;
      const a = app as Record<string, unknown>;
      if (typeof a.name === 'string') name = a.name;
      if (typeof a.image === 'string') icon = a.image;
      const author = a.author as Record<string, unknown> | undefined;
      if (author && typeof author.name === 'string') developer = author.name;
      break;
    } catch {
      // A malformed block: fall back to meta tags.
    }
  }
  name ??= metaContent(html, 'og:title')?.replace(/\s+[-–]\s+Apps on Google Play$/i, '');
  icon ??= metaContent(html, 'og:image');
  if (!name) return null;
  return {
    platform: 'android',
    name,
    bundleId: pkg,
    storeUrl: playUrl(pkg),
    ...(developer ? { developer } : {}),
    ...(icon ? { icon } : {}),
  };
}

export const playUrl = (pkg: string) => `https://play.google.com/store/apps/details?id=${pkg}`;
export const appStoreUrl = (id: string) => `https://apps.apple.com/app/id${id}`;

/** A slug for the manifest's `app` id: lower-case letters, digits and dashes, 2–63 characters. */
export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[:–—|(]/)[0]!
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '');
  if (base.length >= 2) return base;
  return base ? `${base}-app` : '';
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 6000;
const HEADERS = { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; IAUTI-Platform-Dashboard)' };

async function itunes(fetcher: Fetch, path: string): Promise<StoreApp[]> {
  const res = await fetcher(`https://itunes.apple.com/${path}`, { headers: HEADERS, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new StoreError(res.status);
  return parseItunes(await res.json());
}

/** Looks a package up on Google Play. `null` when Play has no such app (404). */
export async function lookupPlay(fetcher: Fetch, pkg: string): Promise<StoreApp | null> {
  if (!BUNDLE_RE.test(pkg)) return null;
  const res = await fetcher(`${playUrl(encodeURIComponent(pkg))}&hl=en&gl=US`, {
    headers: { ...HEADERS, accept: 'text/html' },
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new StoreError(res.status);
  return parsePlayPage(await res.text(), pkg);
}

const why = (e: unknown): 'timeout' | number | string =>
  e instanceof StoreError ? e.status : e instanceof Error ? (e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : e.message) : String(e);

/**
 * Searches the stores for what the user typed. Every store is tried on its own; one failing adds
 * a note and the others still answer. Fails only when the query itself is unusable.
 */
export async function findApps(raw: string, opts: { country?: string; fetch?: Fetch; limit?: number } = {}): Promise<FindResult> {
  const fetcher = opts.fetch ?? fetch;
  const country = opts.country && COUNTRY_RE.test(opts.country) ? opts.country : 'us';
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 25);
  const q = parseQuery(raw);
  if (q.kind === 'empty') return { ok: false, error: 'empty' };
  if (q.kind === 'term' && q.term.length > 100) return { ok: false, error: 'tooLong' };

  const notes: FindNote[] = [];
  const tasks: Promise<StoreApp[]>[] = [];
  const apple = (path: string) =>
    tasks.push(itunes(fetcher, path).catch((e) => { notes.push({ kind: 'failed', store: 'App Store', reason: why(e) }); return []; }));
  const play = (pkg: string) =>
    tasks.push(lookupPlay(fetcher, pkg).then((a) => (a ? [a] : [])).catch((e) => { notes.push({ kind: 'failed', store: 'Google Play', reason: why(e) }); return []; }));

  switch (q.kind) {
    case 'appleId':
      apple(`lookup?id=${q.id}&country=${q.country ?? country}`);
      break;
    case 'bundle':
      apple(`lookup?bundleId=${encodeURIComponent(q.id)}&country=${country}`);
      play(q.id);
      break;
    case 'playPackage':
      play(q.id);
      break;
    case 'term':
      apple(`search?entity=software&term=${encodeURIComponent(q.term)}&country=${country}&limit=${limit}`);
      break;
  }
  const apps = (await Promise.all(tasks)).flat();
  if (q.kind === 'term') notes.push({ kind: 'playNoSearch' });
  return { ok: true, apps, notes };
}
