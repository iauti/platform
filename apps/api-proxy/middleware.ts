import { ipAddress, rewrite } from '@vercel/functions';

declare const process: { env: Record<string, string | undefined> };

// api.iautilabs.com → the Supabase app API.
//
// The SDKs default to https://api.iautilabs.com/functions/v1/platform-api, so no app has the
// backend's address compiled in; moving the backend is a change here, not an app release.
// Only the app API and the update screen's images are forwarded: auth, the database and the rest
// of storage stay on their own address.
//
// Vercel rewrites at its CDN, so request bodies (reports with screenshots) stream through
// without passing a function. The backend then sees Vercel's address instead of the caller's,
// so the caller's IP goes along in a header with a shared secret (see limits.ts clientIp).

export const API_PATH = '/functions/v1/platform-api';
/** Update screen images (spec §6.0): /images/<project id>/<file> → the public appops-images bucket. */
export const IMAGES_PATH = '/images/';
const IMAGE = /^\/images\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([a-z0-9-]{1,64}\.(?:png|jpe?g|webp))$/;
export const PROXY_IP_HEADER = 'x-iauti-client-ip';
export const PROXY_SECRET_HEADER = 'x-iauti-proxy-secret';

export interface ProxyEnv {
  /** The backend origin, e.g. https://<ref>.supabase.co. */
  upstream: string;
  /** Shared with the platform-api function (API_PROXY_SECRET). */
  secret?: string;
}

export type Route =
  | { kind: 'health' }
  | { kind: 'not-found' }
  | { kind: 'forward'; url: URL; headers: Headers }
  | { kind: 'image'; url: URL };

export function route(request: Request, env: ProxyEnv, ip: string | undefined): Route {
  const url = new URL(request.url);
  if (url.pathname === '/' || url.pathname === '/health') return { kind: 'health' };
  if (url.pathname.startsWith(IMAGES_PATH)) {
    const m = IMAGE.exec(url.pathname);
    if (!m || (request.method !== 'GET' && request.method !== 'HEAD')) return { kind: 'not-found' };
    return { kind: 'image', url: new URL(`${env.upstream.replace(/\/+$/, '')}/storage/v1/object/public/appops-images/${m[1]}/${m[2]}`) };
  }
  if (url.pathname !== API_PATH && !url.pathname.startsWith(`${API_PATH}/`)) return { kind: 'not-found' };
  // Appended, so the upstream may carry a path of its own.
  const target = new URL(env.upstream.replace(/\/+$/, '') + url.pathname + url.search);
  const headers = new Headers(request.headers);
  // Never pass on what a caller claims; only the proxy sets these.
  headers.delete(PROXY_IP_HEADER);
  headers.delete(PROXY_SECRET_HEADER);
  if (env.secret && ip) {
    headers.set(PROXY_IP_HEADER, ip);
    headers.set(PROXY_SECRET_HEADER, env.secret);
  }
  return { kind: 'forward', url: target, headers };
}

// Vercel loads this one file as is (no bundling), so everything lives here.
export const config = { matcher: '/:path*' };

export default function middleware(request: Request) {
  const upstream = process.env.API_UPSTREAM;
  if (!upstream) return new Response('API_UPSTREAM is not set', { status: 500 });
  const r = route(request, { upstream, secret: process.env.API_PROXY_SECRET }, ipAddress(request));
  if (r.kind === 'health') return new Response('ok', { headers: { 'cache-control': 'no-store' } });
  if (r.kind === 'not-found') return new Response('not found', { status: 404 });
  // No caller headers: the bucket is public, and cookies or keys have no business there.
  if (r.kind === 'image') return rewrite(r.url, { request: { headers: new Headers() } });
  return rewrite(r.url, { request: { headers: r.headers } });
}
