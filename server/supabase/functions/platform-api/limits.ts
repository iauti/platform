// Abuse limits for the app API (pure, so they are tested with the SDK plugins).
//
// Size and shape limits answer before anything is stored:
//   400  malformed field                     (the SDK drops the report: retrying cannot help)
//   413  too large: body, message, too many or too big attachments, context, traits
//   415  an attachment that is not a PNG, JPEG or WebP image
// Rate limits are fixed windows counted in Postgres (ops.rate_limits via ops_api.rate_limit),
// per project key, per install and per client IP (hashed, never stored in the clear):
//   429  with `retry-after` seconds        (the SDK keeps the report queued and tries later)

export const MAX_MESSAGE = 8000; // also the reports.message / messages.body check in the schema
export const MAX_EMAIL = 320;
export const MAX_CONTEXT_BYTES = 16 * 1024;
export const MAX_TRAITS_BYTES = 4096;
export const MAX_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // the bucket's file_size_limit
export const MAX_URL = 2048;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const; // the bucket's allowed_mime_types
/** Reports carry base64 screenshots; everything else is small JSON. */
export const MAX_REPORT_BODY = MAX_ATTACHMENTS * Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 64 * 1024;
export const MAX_SMALL_BODY = 64 * 1024;

const ID = /^[A-Za-z0-9_-]{8,64}$/;
const KINDS = ['bug', 'idea', 'question', 'praise'];

export type Route = 'report' | 'reply' | 'check-in';
export interface Limit {
  /** Requests allowed per window. */
  limit: number;
  /** Window length in seconds. */
  window: number;
}

/**
 * Per hour. Generous for a real app (the SDK checks in on start, on version change, after
 * identify and at most every few hours; people send a handful of reports), tight for a script.
 */
export const LIMITS: Record<Route, { key: Limit; install?: Limit; token?: Limit; ip: Limit }> = {
  report: { key: { limit: 500, window: 3600 }, install: { limit: 10, window: 3600 }, ip: { limit: 30, window: 3600 } },
  reply: { key: { limit: 1000, window: 3600 }, token: { limit: 30, window: 3600 }, ip: { limit: 60, window: 3600 } },
  'check-in': { key: { limit: 30_000, window: 3600 }, install: { limit: 60, window: 3600 }, ip: { limit: 600, window: 3600 } },
};

export interface Check extends Limit {
  bucket: string;
}

/** The buckets one request counts against. `who` values that are missing are skipped. */
export function checksFor(route: Route, key: string, who: { install?: string | null; token?: string | null; ip?: string | null }): Check[] {
  const l = LIMITS[route];
  const out: Check[] = [{ bucket: `${route}:key:${key}`, ...l.key }];
  if (l.install && who.install) out.push({ bucket: `${route}:install:${key}:${who.install}`, ...l.install });
  if (l.token && who.token) out.push({ bucket: `${route}:token:${who.token}`, ...l.token });
  if (who.ip) out.push({ bucket: `${route}:ip:${who.ip}`, ...l.ip });
  return out;
}

/** Headers the api.iautilabs.com proxy (apps/api-proxy) sets: the caller's IP and the shared secret. */
export const PROXY_IP_HEADER = 'x-iauti-client-ip';
export const PROXY_SECRET_HEADER = 'x-iauti-proxy-secret';

/**
 * The caller's IP, or null. Behind our proxy the gateway sees the proxy's address, so the IP the
 * proxy forwards is used, but only with the right secret: a direct caller cannot pick its own IP.
 */
export function clientIp(headers: Headers, proxySecret?: string | null): string | null {
  if (proxySecret && equal(headers.get(PROXY_SECRET_HEADER) ?? '', proxySecret)) {
    const viaProxy = headers.get(PROXY_IP_HEADER)?.trim();
    if (viaProxy) return viaProxy.slice(0, 64);
  }
  const direct = headers.get('cf-connecting-ip') ?? headers.get('x-real-ip');
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0];
  const ip = (direct ?? forwarded ?? '').trim();
  return ip ? ip.slice(0, 64) : null;
}

/** Compares without stopping at the first different character. */
function equal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A short, one-way tag for an IP, so rate-limit rows never hold the address itself. */
export async function hashIp(ip: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${ip}`));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class LimitError extends Error {
  constructor(readonly status: 400 | 413 | 415, message: string) {
    super(message);
  }
}

/** Decoded size of a base64 string without decoding it. */
export const base64Bytes = (data: string) => {
  const pad = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  return Math.floor((data.length * 3) / 4) - pad;
};

/** The image type the bytes really are, from their magic numbers. */
export function sniffImage(bytes: Uint8Array): (typeof IMAGE_TYPES)[number] | null {
  const at = (i: number, ...sig: number[]) => sig.every((b, j) => bytes[i + j] === b);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return null;
}

const jsonBytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v ?? null)).length;
const isImageType = (t: unknown): t is string => typeof t === 'string' && (IMAGE_TYPES as readonly string[]).includes(t.toLowerCase());

/** Checks a report's shape and sizes; throws a LimitError. Attachment bytes are checked again after decoding. */
export function validateReport(report: unknown): asserts report is Record<string, unknown> & { id: string; message: string } {
  if (!report || typeof report !== 'object' || Array.isArray(report)) throw new LimitError(400, 'report');
  const r = report as Record<string, unknown>;
  if (typeof r.id !== 'string' || !ID.test(r.id)) throw new LimitError(400, 'report.id');
  if (typeof r.message !== 'string' || !r.message.trim()) throw new LimitError(400, 'report.message');
  if (r.message.length > MAX_MESSAGE) throw new LimitError(413, `report.message is longer than ${MAX_MESSAGE} characters`);
  if (r.kind !== undefined && !KINDS.includes(r.kind as string)) throw new LimitError(400, 'report.kind');
  if (r.email != null && (typeof r.email !== 'string' || r.email.length > MAX_EMAIL)) throw new LimitError(400, 'report.email');
  if (r.context !== undefined && jsonBytes(r.context) > MAX_CONTEXT_BYTES) throw new LimitError(413, 'report.context too large');
  if (r.app !== undefined && jsonBytes(r.app) > MAX_CONTEXT_BYTES) throw new LimitError(413, 'report.app too large');
  const list = r.attachments ?? [];
  if (!Array.isArray(list)) throw new LimitError(400, 'report.attachments');
  if (list.length > MAX_ATTACHMENTS) throw new LimitError(413, `at most ${MAX_ATTACHMENTS} attachments`);
  for (const raw of list) {
    const a = (raw ?? {}) as Record<string, unknown>;
    if (!isImageType(a.contentType)) throw new LimitError(415, 'attachments must be PNG, JPEG or WebP images');
    if (typeof a.data === 'string' && a.data) {
      if (base64Bytes(a.data) > MAX_ATTACHMENT_BYTES) throw new LimitError(413, 'attachment larger than 5 MB');
    } else if (typeof a.url === 'string') {
      if (a.url.length > MAX_URL || !/^https:\/\//i.test(a.url)) throw new LimitError(400, 'attachment url must be https');
    } else {
      throw new LimitError(400, 'attachment needs data or url');
    }
  }
}

/** Reads at most `max` bytes of the body; more is a 413 without reading the rest. */
export async function readLimited(req: Request, max: number): Promise<string> {
  const declared = Number(req.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) throw new LimitError(413, 'payload too large');
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel().catch(() => {});
      throw new LimitError(413, 'payload too large');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return new TextDecoder().decode(all);
}
