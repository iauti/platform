// Generated from packages/push/src/rpc-store.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** PushStore over the ops_api SQL functions (service role). Errors carry the SQLSTATE only. */
import { isTokenType } from './token.ts';
import { PushError, type AutoCandidate, type PushStore } from './store.ts';
import { isProvider, isVia, type PushMessage, type Recipient } from './types.ts';

export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

type Row = Record<string, unknown>;
const rows = (data: unknown): Row[] => (Array.isArray(data) ? (data as Row[]) : data && typeof data === 'object' ? [data as Row] : []);
const s = (v: unknown) => (typeof v === 'string' && v ? v : null);

export function rpcPushStore(client: RpcClient): PushStore {
  async function call(fn: string, args: Record<string, unknown>) {
    const { data, error } = await client.rpc(fn, args);
    // The message is the short reason the SQL raised (`audience.empty`), never row content.
    if (error) throw new PushError(error.code ?? 'error', error.code === '22023' ? error.message : undefined);
    return data;
  }
  return {
    async saveProvider(userId, projectId, provider, sealed, summary) {
      await call('push_save_provider', { p_user: userId, p_project: projectId, p_provider: provider, p_secret: sealed, p_summary: summary });
    },
    async providers(projectId) {
      return rows(await call('push_provider_secrets', { p_project: projectId }))
        .filter((r) => isProvider(r.provider) && typeof r.secret === 'string')
        .map((r) => ({ provider: r.provider as never, secret: String(r.secret), summary: (r.summary as Record<string, unknown>) ?? {} }));
    },
    async createSend(i) {
      const r = rows(
        await call('push_create_send', {
          p_user: i.userId,
          p_project: i.projectId,
          p_key: i.idempotencyKey,
          p_kind: i.kind,
          p_via: i.via,
          p_audience: i.audience,
          p_message: i.message,
        }),
      )[0];
      if (!r?.id) throw new PushError('no_send');
      const status = r.status === 'done' || r.status === 'failed' ? r.status : 'sending';
      return { id: String(r.id), created: r.created === true, status, matched: Number(r.matched ?? 0) };
    },
    async sendContext(sendId) {
      const r = rows(await call('push_send_context', { p_send: sendId }))[0];
      if (!r?.project_id || !isVia(r.via)) return null;
      return { projectId: String(r.project_id), projectSlug: String(r.project_slug), via: r.via, platform: String(r.platform), message: (r.message as PushMessage) ?? {} };
    },
    async claim(sendId, limit) {
      return rows(await call('push_claim', { p_send: sendId, p_limit: limit }))
        .filter((r) => typeof r.push_token === 'string' && isTokenType(r.token_type) && isProvider(r.provider))
        .map(
          (r): Recipient => ({
            installId: String(r.install_id),
            installHash: String(r.install_hash),
            userId: s(r.user_id),
            pushToken: String(r.push_token),
            tokenType: r.token_type as Recipient['tokenType'],
            platform: String(r.platform),
            version: String(r.app_version),
            target: s(r.target),
            storeUrl: s(r.store_url),
            locale: s(r.locale),
            installSource: s(r.install_source),
            provider: r.provider as Recipient['provider'],
          }),
        );
    },
    async record(sendId, results) {
      if (results.length) await call('push_record', { p_send: sendId, p_results: results });
    },
    async finish(sendId, status, error) {
      await call('push_finish', { p_send: sendId, p_status: status, p_error: error ?? null });
    },
    async autoCandidates() {
      return rows(await call('push_auto_candidates', {}))
        .filter((r) => r.kind === 'new_version' || r.kind === 'below_minimum')
        .map((r): AutoCandidate => ({ projectId: String(r.project_id), platform: String(r.platform), kind: r.kind as AutoCandidate['kind'], version: String(r.version), message: r.message ?? null }));
    },
  };
}
