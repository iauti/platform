// IAUTI Platform app API. Apps authenticate with the project's public key in `x-platform-key`
// (`ipk_…`). Older SDKs send `x-appops-key` and keys made before the rename start with `aop_`;
// both are still accepted. The legacy `appops-api` function runs this same file.
//
//   GET  /v1/manifest              the live manifest (ETag / If-None-Match → 304)
//   POST /v1/check-in              a PresenceSnapshot from the SDK → 204
//   POST /v1/reports               { report, installId? } → { threadToken, attachmentsDropped? }
//   GET  /v1/threads/:token        messages of one report thread
//   POST /v1/threads/:token        { body } → 204
//
// Abuse limits (limits.ts): size and type checks answer 400 / 413 / 415 before anything is
// stored; POSTs count against fixed hourly windows per key, install / thread and client IP and
// answer 429 with `retry-after` when one is full.
//
// Plans (packages/billing): on Free a report is stored without its screenshots (201 with
// `attachmentsDropped: n`); on paid plans they are stored. Over the monthly-install limit nothing
// is refused; once the install cap applies (7 days over, or above 120%), screenshots are dropped.
// Notifications (packages/notifications): a new report and a user's reply notify the project's
// members after the write succeeded, in the background (EdgeRuntime.waitUntil); a mail failure
// never changes the response.
//
// All data goes through the ops_api SQL functions with the service role. The schema is
// exposed to PostgREST, but only service_role may execute its functions.
// Never logs report text, traits or tokens.
import { entitlements, feedbackAttachments, type RpcClient } from '../_shared/billing/index.ts';
import { dispatch } from '../_shared/notifications/index.ts';
import { notifierFor, serviceClient, waitUntil } from '../_shared/server.ts';
import { reportError } from '../_shared/observe.ts';
import { manifestHeaders, notModified } from './manifest-cache.ts';
import {
  LimitError,
  MAX_ATTACHMENT_BYTES,
  MAX_MESSAGE,
  MAX_REPORT_BODY,
  MAX_SMALL_BODY,
  MAX_TRAITS_BYTES,
  checksFor,
  clientIp,
  hashIp,
  readLimited,
  sniffImage,
  validateReport,
  type Route,
} from './limits.ts';

const supabase = serviceClient();
const api = supabase.schema('ops_api');
const notifier = notifierFor(api as unknown as RpcClient);
// The bucket name predates the rename to IAUTI Platform (buckets cannot be renamed).
const storage = supabase.storage.from('appops-attachments');

/** Call an ops_api function; Postgres errors become HTTP errors. */
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await api.rpc(fn, args);
  if (error) fromDb(error);
  return data as T;
}

/** Shared with apps/api-proxy, which forwards the caller's IP under api.iautilabs.com. */
const PROXY_SECRET = Deno.env.get('API_PROXY_SECRET') ?? null;
const IP_SALT = Deno.env.get('RATE_LIMIT_SALT') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ID = /^[A-Za-z0-9_-]{8,64}$/;

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, x-platform-key, x-appops-key, if-none-match',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-expose-headers': 'etag, retry-after',
};
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', ...headers } });
const empty = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers: { ...cors, ...headers } });
const fail = (status: number, error: string) => json(status, { error });

class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly headers: Record<string, string> = {}) {
    super(message);
  }
}

async function readJson(req: Request, max: number): Promise<Record<string, unknown>> {
  const text = await readLimited(req, max);
  try {
    const value = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'body must be a JSON object');
  }
}

/** Map Postgres errors raised by ops_api to HTTP. */
function fromDb(err: unknown): never {
  const code = (err as { code?: string }).code;
  if (code === '28000') throw new HttpError(401, 'unknown key');
  if (code === 'P0002') throw new HttpError(404, 'not found');
  if (code === '23514' || code === '22P02' || code === '23502') throw new HttpError(400, 'invalid payload');
  throw err;
}

/**
 * Count this request against its rate-limit windows. Also rejects an unknown key (401), so made-up
 * keys never create rows. If the limiter itself fails the request goes through: a limiter outage
 * must not take feedback down with it.
 */
async function rateLimit(req: Request, route: Route, key: string, who: { install?: string | null; token?: string | null }) {
  const ip = clientIp(req.headers, PROXY_SECRET);
  const checks = checksFor(route, key, { ...who, ip: ip ? await hashIp(ip, IP_SALT) : null });
  const { data, error } = await api.rpc('rate_limit', { p_key: key, p_checks: checks });
  if (error) {
    if ((error as { code?: string }).code === '28000') throw new HttpError(401, 'unknown key');
    console.error('platform-api rate_limit', (error as { code?: string }).code ?? 'error');
    return;
  }
  const retryAfter = typeof data === 'number' ? data : null;
  if (retryAfter) throw new HttpError(429, 'too many requests, try again later', { 'retry-after': String(retryAfter) });
}

/** The project, its plan and whether its account is past the install grace (screenshots pause). */
async function projectPlan(key: string): Promise<{ projectId: string; plan: string; installsCapped: boolean }> {
  const rows = await rpc<{ project_id: string; plan: string; installs_capped: boolean }[] | null>('project_entitlements', { p_key: key });
  const row = rows?.[0];
  if (!row) throw new HttpError(401, 'unknown key');
  return { projectId: row.project_id, plan: row.plan, installsCapped: Boolean(row.installs_capped) };
}

function decodeBase64(data: string): Uint8Array {
  const bin = atob(data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

type Attachment = { filename?: string; contentType?: string; data?: string | null; url?: string | null; bytes?: number };

/** Upload base64 attachments to `<project>/<report>/<n>-<name>` and keep only the storage path. */
/** Attachments were checked by validateReport; here the decoded bytes must really be that image. */
async function storeAttachments(projectId: string, reportId: string, list: unknown): Promise<Attachment[]> {
  if (!Array.isArray(list)) return [];
  const decoded = list.map((raw) => {
    const a = raw as Attachment;
    if (typeof a.data !== 'string' || !a.data) return null;
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(a.data);
    } catch {
      throw new HttpError(400, 'attachment data is not base64');
    }
    if (bytes.length > MAX_ATTACHMENT_BYTES) throw new HttpError(413, 'attachment larger than 5 MB');
    const type = sniffImage(bytes);
    if (!type) throw new HttpError(415, 'attachments must be PNG, JPEG or WebP images');
    return { bytes, type };
  });
  const out: Attachment[] = [];
  for (const [n, raw] of list.entries()) {
    const a = raw as Attachment;
    const filename = (typeof a.filename === 'string' ? a.filename : `attachment-${n}`).replace(/[^\w.-]/g, '_').slice(0, 80);
    const file = decoded[n];
    if (file) {
      const { bytes, type: contentType } = file;
      const path = `${projectId}/${reportId}/${n}-${filename}`;
      const { error } = await storage.upload(path, bytes, { contentType, upsert: true });
      if (error) throw error;
      out.push({ filename, contentType, bytes: bytes.length, url: `storage://appops-attachments/${path}` });
    } else if (typeof a.url === 'string') {
      out.push({ filename, contentType: String(a.contentType).toLowerCase(), url: a.url, ...(typeof a.bytes === 'number' ? { bytes: a.bytes } : {}) });
    }
  }
  return out;
}

async function route(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return empty(204);
  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*?\/(?:platform|appops)-api/, '') || '/';
  const key = req.headers.get('x-platform-key') ?? req.headers.get('x-appops-key') ?? url.searchParams.get('key') ?? '';
  if (!/^(?:ipk|aop)_[0-9a-f]{36}$/.test(key)) return fail(401, 'missing or malformed x-platform-key');

  if (req.method === 'GET' && path === '/v1/manifest') {
    const rows = await rpc<{ manifest: unknown; revision: number }[]>('manifest', { p_key: key });
    const row = rows?.[0];
    if (!row) return fail(401, 'unknown key');
    const headers = manifestHeaders(row.revision);
    if (notModified(req.headers.get('if-none-match'), row.revision)) return empty(304, headers);
    return json(200, row.manifest, headers);
  }

  if (req.method === 'POST' && path === '/v1/check-in') {
    const body = await readJson(req, MAX_SMALL_BODY);
    if (typeof body.installId !== 'string' || !ID.test(body.installId)) return fail(400, 'installId');
    const identity = body.identity as Record<string, unknown> | undefined;
    if (identity?.traits && JSON.stringify(identity.traits).length > MAX_TRAITS_BYTES) return fail(413, 'traits too large');
    await rateLimit(req, 'check-in', key, { install: body.installId });
    await rpc('check_in', { p_key: key, p_snapshot: body });
    return empty(204);
  }

  if (req.method === 'POST' && path === '/v1/reports') {
    const body = await readJson(req, MAX_REPORT_BODY);
    const report = body.report;
    validateReport(report);
    const installId = typeof body.installId === 'string' && ID.test(body.installId) ? body.installId : null;
    await rateLimit(req, 'report', key, { install: installId });
    const { projectId, plan, installsCapped } = await projectPlan(key);
    const allowed = feedbackAttachments(entitlements(plan, { installsCapped }), report.attachments as unknown[]);
    const attachments = await storeAttachments(projectId, report.id, allowed.keep);
    const stored = await rpc<{ token: string; created: boolean }>('submit_report_v2', {
      p_key: key,
      p_report: { ...report, attachments },
      p_install: installId,
    });
    // A retried report id is not new feedback.
    if (stored.created) {
      dispatch(notifier, { type: 'feedback.received', projectId, reportId: report.id, kind: typeof report.kind === 'string' ? report.kind : 'bug' }, waitUntil);
    }
    return json(201, allowed.dropped ? { threadToken: stored.token, attachmentsDropped: allowed.dropped } : { threadToken: stored.token });
  }

  const thread = path.match(/^\/v1\/threads\/([0-9a-f]{48})$/);
  if (thread) {
    const token = thread[1]!;
    if (req.method === 'GET') {
      const rows = await rpc<{ id: string; author: string; body: string; created_at: string }[]>('thread', {
        p_key: key,
        p_token: token,
      });
      if (!rows?.length) return fail(404, 'not found');
      return json(200, rows.map((r) => ({ id: r.id, from: r.author, body: r.body, at: new Date(r.created_at).toISOString() })));
    }
    if (req.method === 'POST') {
      const body = await readJson(req, MAX_SMALL_BODY);
      if (typeof body.body !== 'string' || !body.body.trim()) return fail(400, 'body');
      if (body.body.length > MAX_MESSAGE) return fail(413, `body is longer than ${MAX_MESSAGE} characters`);
      await rateLimit(req, 'reply', key, { token });
      const on = await rpc<{ project_id: string; report_id: string; message_id?: string }>('thread_reply_v2', { p_key: key, p_token: token, p_body: body.body });
      dispatch(notifier, { type: 'thread.replied', projectId: on.project_id, reportId: on.report_id, messageId: on.message_id }, waitUntil);
      return empty(204);
    }
  }

  return fail(404, 'no such route');
}

Deno.serve(async (req) => {
  try {
    return await route(req);
  } catch (err) {
    if (err instanceof HttpError) return json(err.status, { error: err.message }, err.headers);
    if (err instanceof LimitError) return fail(err.status, err.message);
    console.error('platform-api', (err as { code?: string }).code ?? (err as Error).name);
    await reportError('platform-api', err, { route: new URL(req.url).pathname.replace(/\/[^/]{20,}(?=\/|$)/g, '/:id') });
    return fail(500, 'internal error');
  }
});
