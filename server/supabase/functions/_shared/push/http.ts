// Generated from packages/push/src/http.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/**
 * The `push` edge function as a plain `(Request) => Response`:
 *
 *   POST /providers { projectId, provider, config }        owner JWT → 201 { provider, summary, signingSecret? }
 *   POST /send      { projectId, idempotencyKey, via, audience, message }   owner JWT → 200 SendSummary & { created }
 *   POST /auto      x-cron-secret                           → 200 AutoResult
 *
 * The database decides who may do what (an owner; Pro for cloud delivery and automatic sends) and
 * answers with a SQLSTATE mapped here: 402 plan, 403 not an owner, 409 no provider, 400 bad input.
 * Credentials are encrypted here (PUSH_SECRETS_KEY) before they reach the database and are never
 * returned; the webhook signing secret is returned once, when it is made. Logs carry codes and
 * counts only: never tokens, credentials or message text.
 */
import { runAutoReminders } from './auto.ts';
import { CredentialsError, parseCredentials } from './credentials.ts';
import { encryptSecret, sameSecret } from './crypto.ts';
import { messageProblem } from './message.ts';
import { deliverSend, type DeliverDeps } from './send.ts';
import { buildSenders, secretContext } from './senders.ts';
import { PushError, type PushStore } from './store.ts';
import { isProvider, isVia, type Audience, type Fetch, type PushMessage } from './types.ts';

export interface PushCaller {
  userId: string;
}

export interface PushLog {
  info(event: string, fields?: Record<string, string | number | boolean | null>): void;
  error(event: string, fields?: Record<string, string | number | boolean | null>): void;
}

export interface PushHandlerDeps {
  store: PushStore;
  /** From PUSH_SECRETS_KEY; null when it is not set (then credentials cannot be saved or used: 503). */
  secretsKey: CryptoKey | null;
  authenticate(req: Request): Promise<PushCaller | null>;
  /** JOBS_CRON_SECRET; empty: /auto answers 503. */
  cronSecret: string;
  fetch: Fetch;
  log?: PushLog;
  now?: () => number;
  /** How long one call may deliver before it stops (the send stays resumable). Default 110 s. */
  budgetMs?: number;
  basePath?: RegExp;
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const silent: PushLog = { info() {}, error() {} };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS: Record<string, number> = { PT402: 402, PT403: 403, PT409: 409, '22023': 400, '28000': 401 };

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const v = await req.json();
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function audienceOf(v: unknown): Audience | null {
  if (!v || typeof v !== 'object') return null;
  const a = v as Record<string, unknown>;
  if (typeof a.platform !== 'string') return null;
  const outcomes = Array.isArray(a.outcomes) ? a.outcomes.filter((o): o is 'recommended' | 'required' => o === 'recommended' || o === 'required') : [];
  const below = typeof a.below === 'string' && a.below.trim() ? a.below.trim() : undefined;
  return { platform: a.platform, ...(outcomes.length ? { outcomes } : {}), ...(below ? { below } : {}) };
}

export function createPushHandler(deps: PushHandlerDeps): (req: Request) => Promise<Response> {
  const log = deps.log ?? silent;
  const base = deps.basePath ?? /^.*?\/push(?=\/|$)/;
  const now = deps.now ?? Date.now;

  const deliverDeps = (deadline: number): DeliverDeps => ({
    store: deps.store,
    now,
    deadline,
    async senders(projectId) {
      if (!deps.secretsKey) throw new PushError('not_configured');
      return buildSenders(projectId, await deps.store.providers(projectId), deps.secretsKey, { fetch: deps.fetch, now });
    },
  });

  function refusal(err: unknown): Response | null {
    if (err instanceof PushError && STATUS[err.code]) {
      log.info('push.refused', { code: err.code });
      return json(STATUS[err.code]!, { error: err.code, ...(err.reason ? { reason: err.reason } : {}) });
    }
    return null;
  }

  async function providers(req: Request) {
    const caller = await deps.authenticate(req);
    if (!caller) return json(401, { error: 'sign in first' });
    if (!deps.secretsKey) return json(503, { error: 'not_configured' });
    const b = await body(req);
    const projectId = typeof b.projectId === 'string' ? b.projectId : '';
    if (!UUID.test(projectId)) return json(400, { error: 'projectId' });
    if (!isProvider(b.provider)) return json(400, { error: 'provider' });
    let parsed;
    try {
      parsed = await parseCredentials(b.provider, b.config);
    } catch (err) {
      if (err instanceof CredentialsError) return json(400, { error: '22023', reason: err.code });
      throw err;
    }
    const sealed = await encryptSecret(deps.secretsKey, JSON.stringify(parsed.secret), secretContext(projectId, parsed.provider));
    try {
      await deps.store.saveProvider(caller.userId, projectId, parsed.provider, sealed, parsed.summary);
    } catch (err) {
      const r = refusal(err);
      if (r) return r;
      throw err;
    }
    log.info('push.provider.saved', { provider: parsed.provider });
    return json(201, { provider: parsed.provider, summary: parsed.summary, ...(parsed.revealOnce ?? {}) });
  }

  async function send(req: Request) {
    const caller = await deps.authenticate(req);
    if (!caller) return json(401, { error: 'sign in first' });
    const b = await body(req);
    const projectId = typeof b.projectId === 'string' ? b.projectId : '';
    const key = typeof b.idempotencyKey === 'string' ? b.idempotencyKey.trim() : '';
    const audience = audienceOf(b.audience);
    if (!UUID.test(projectId)) return json(400, { error: 'projectId' });
    if (!key || key.length > 200) return json(400, { error: 'idempotencyKey' });
    if (!isVia(b.via)) return json(400, { error: 'via' });
    if (!audience) return json(400, { error: '22023', reason: 'audience' });
    const problem = messageProblem(b.message);
    if (problem) return json(400, { error: '22023', reason: problem });
    if (!deps.secretsKey) return json(503, { error: 'not_configured' });
    let created;
    try {
      created = await deps.store.createSend({ userId: caller.userId, projectId, idempotencyKey: `manual:${key}`, kind: 'manual', via: b.via, audience, message: b.message as PushMessage });
    } catch (err) {
      const r = refusal(err);
      if (r) return r;
      throw err;
    }
    if (created.status !== 'sending') return json(200, { sendId: created.id, created: false, status: created.status, claimed: 0, sent: 0, failed: 0, invalid: 0 });
    const summary = await deliverSend(deliverDeps(now() + (deps.budgetMs ?? 110_000)), created.id);
    log.info('push.send', { created: created.created, status: summary.status, claimed: summary.claimed, sent: summary.sent, failed: summary.failed, invalid: summary.invalid });
    return json(200, { ...summary, created: created.created });
  }

  async function auto(req: Request) {
    if (!deps.cronSecret) return json(503, { error: 'not_configured' });
    if (!sameSecret(req.headers.get('x-cron-secret') ?? '', deps.cronSecret)) return json(401, { error: 'unauthorized' });
    if (!deps.secretsKey) return json(503, { error: 'not_configured' });
    const deadline = now() + (deps.budgetMs ?? 110_000);
    const result = await runAutoReminders({
      store: deps.store,
      deliver: (id) => deliverSend(deliverDeps(deadline), id),
      log: (event, fields) => log.error(event, fields),
    });
    log.info('push.auto', { ...result });
    return json(200, result);
  }

  return async (req: Request) => {
    const path = new URL(req.url).pathname.replace(base, '') || '/';
    try {
      if (req.method !== 'POST') return json(405, { error: 'POST only' });
      if (path === '/providers') return await providers(req);
      if (path === '/send') return await send(req);
      if (path === '/auto') return await auto(req);
      return json(404, { error: 'no such route' });
    } catch (err) {
      log.error('push.error', { error: String((err as { code?: string }).code ?? (err as Error)?.name ?? 'error').slice(0, 64) });
      return json(500, { error: 'internal error' });
    }
  };
}
