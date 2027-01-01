// Generated from packages/team/src/rpc-store.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** TeamStore over the ops_api SQL functions (service role). Errors carry the SQLSTATE only. */
import { mailLocale } from '../mail/index.ts';
import { TeamError, type TeamStore } from './store.ts';

export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

type Row = Record<string, unknown>;
const first = (data: unknown): Row | null => {
  const row = Array.isArray(data) ? data[0] : data;
  return row && typeof row === 'object' ? (row as Row) : null;
};

export function rpcTeamStore(client: RpcClient): TeamStore {
  async function call(fn: string, args: Record<string, unknown>) {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new TeamError(error.code ?? 'error');
    return data;
  }
  return {
    async createInvite(userId, projectId, email) {
      const row = first(await call('team_create_invite', { p_user: userId, p_project: projectId, p_email: email }));
      if (!row?.invite_id || typeof row.token !== 'string') throw new TeamError('no_invite');
      return { inviteId: String(row.invite_id), token: row.token, expiresAt: String(row.expires_at) };
    },
    async inviteMail(inviteId) {
      const row = first(await call('invite_mail', { p_invite: inviteId }));
      if (!row?.email) return null;
      return {
        email: String(row.email),
        projectName: String(row.project_name),
        projectSlug: String(row.project_slug),
        inviterEmail: typeof row.inviter_email === 'string' ? row.inviter_email : null,
        inviterLocale: mailLocale(row.inviter_locale),
        expiresAt: String(row.expires_at),
      };
    },
  };
}
