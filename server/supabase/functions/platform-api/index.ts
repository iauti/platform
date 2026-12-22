// IAUTI Platform app API. Apps authenticate with the project's public key in `x-platform-key`
// (`ipk_…`). Older SDKs send `x-appops-key` and keys made before the rename start with `aop_`;
// both are still accepted. The legacy `appops-api` function runs this same file.
//
//   GET  /v1/manifest              the live manifest (ETag / If-None-Match → 304)
//   POST /v1/check-in              a PresenceSnapshot from the SDK → 204
//   POST /v1/reports               { report, installId? } → { threadToken }
//   GET  /v1/threads/:token        messages of one report thread
//   POST /v1/threads/:token        { body } → 204
//
// All data goes through the ops_api SQL functions with the service role. The schema is
// exposed to PostgREST, but only service_role may execute its functions.
// Never logs report text, traits or tokens.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const api = supabase.schema('ops_api');
// The bucket name predates the rename to IAUTI Platform (buckets cannot be renamed).
const storage = supabase.storage.from('appops-attachments');

/** Call an ops_api function; Postgres errors become HTTP errors. */
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await api.rpc(fn, args);
  if (error) fromDb(error);
  return data as T;
}

const MAX_BODY = 8 * 1024 * 1024; // decoded JSON, screenshots included
const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ID = /^[A-Za-z0-9_-]{8,64}$/;

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, x-platform-key, x-appops-key, if-none-match',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-expose-headers': 'etag',
};
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', ...headers } });
const empty = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers: { ...cors, ...headers } });
const fail = (status: number, error: string) => json(status, { error });

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'payload too large');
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

async function projectFor(key: string): Promise<string> {
  const id = await rpc<string | null>('project_for', { p_key: key });
  if (!id) throw new HttpError(401, 'unknown key');
  return id;
}

function decodeBase64(data: string): Uint8Array {
  const bin = atob(data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

type Attachment = { filename?: string; contentType?: string; data?: string | null; url?: string | null; bytes?: number };

/** Upload base64 attachments to `<project>/<report>/<n>-<name>` and keep only the storage path. */
async function storeAttachments(projectId: string, reportId: string, list: unknown): Promise<Attachment[]> {
  if (!Array.isArray(list)) return [];
  const out: Attachment[] = [];
  for (const [n, raw] of list.slice(0, MAX_ATTACHMENTS).entries()) {
    const a = raw as Attachment;
    const contentType = typeof a.contentType === 'string' ? a.contentType : 'application/octet-stream';
    const filename = (typeof a.filename === 'string' ? a.filename : `attachment-${n}`).replace(/[^\w.-]/g, '_').slice(0, 80);
    if (typeof a.data === 'string' && a.data) {
      const bytes = decodeBase64(a.data);
      if (bytes.length > MAX_ATTACHMENT_BYTES) continue;
      const path = `${projectId}/${reportId}/${n}-${filename}`;
      const { error } = await storage.upload(path, bytes, { contentType, upsert: true });
      if (error) throw error;
      out.push({ filename, contentType, bytes: bytes.length, url: `storage://appops-attachments/${path}` });
    } else if (typeof a.url === 'string') {
      out.push({ filename, contentType, url: a.url, ...(typeof a.bytes === 'number' ? { bytes: a.bytes } : {}) });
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
    const etag = `"r${row.revision}"`;
    const headers = { etag, 'cache-control': 'public, max-age=60, stale-while-revalidate=600' };
    // The Supabase gateway may weaken the ETag (W/"r3"); compare without the prefix.
    const sent = (req.headers.get('if-none-match') ?? '').split(',').map((t) => t.trim().replace(/^W\//, ''));
    if (sent.includes(etag)) return empty(304, headers);
    return json(200, row.manifest, headers);
  }

  if (req.method === 'POST' && path === '/v1/check-in') {
    const body = await readJson(req);
    if (typeof body.installId !== 'string' || !ID.test(body.installId)) return fail(400, 'installId');
    const identity = body.identity as Record<string, unknown> | undefined;
    if (identity?.traits && JSON.stringify(identity.traits).length > 4096) return fail(400, 'traits too large');
    await rpc('check_in', { p_key: key, p_snapshot: body });
    return empty(204);
  }

  if (req.method === 'POST' && path === '/v1/reports') {
    const body = await readJson(req);
    const report = body.report as Record<string, unknown> | undefined;
    if (!report || typeof report.id !== 'string' || !ID.test(report.id)) return fail(400, 'report.id');
    if (typeof report.message !== 'string' || !report.message.trim()) return fail(400, 'report.message');
    const installId = typeof body.installId === 'string' && ID.test(body.installId) ? body.installId : null;
    const projectId = await projectFor(key);
    const attachments = await storeAttachments(projectId, report.id, report.attachments);
    const token = await rpc<string>('submit_report', { p_key: key, p_report: { ...report, attachments }, p_install: installId });
    return json(201, { threadToken: token });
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
      const body = await readJson(req);
      if (typeof body.body !== 'string' || !body.body.trim() || body.body.length > 8000) return fail(400, 'body');
      await rpc('thread_reply', { p_key: key, p_token: token, p_body: body.body });
      return empty(204);
    }
  }

  return fail(404, 'no such route');
}

Deno.serve(async (req) => {
  try {
    return await route(req);
  } catch (err) {
    if (err instanceof HttpError) return fail(err.status, err.message);
    console.error('platform-api', (err as { code?: string }).code ?? (err as Error).name);
    return fail(500, 'internal error');
  }
});
