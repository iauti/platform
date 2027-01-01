// Generated from packages/notifications/src/directory.ts by scripts/vendor-server-modules.mjs. Do not edit: change the package and re-run it.
/** Who an event concerns: the Directory port, and an adapter over the ops_api SQL functions. */
import { mailLocale, type Locale } from '../mail/index.ts';
import { preferencesOf, type Preferences } from './events.ts';

export interface Recipient {
  userId: string;
  email: string;
  preferences: Preferences;
  /** The language their mail goes out in (the dashboard language they chose); English when unknown. */
  locale?: Locale;
}

export interface ProjectAudience {
  name: string;
  slug: string;
  members: Recipient[];
}

export interface AccountAudience {
  owner: Recipient | null;
  /** A project of the account, for the billing link (/p/<slug>/billing); null when it has none. */
  projectSlug: string | null;
}

export interface Directory {
  project(projectId: string): Promise<ProjectAudience | null>;
  account(accountId: string): Promise<AccountAudience | null>;
}

export interface RpcClient {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

type Row = Record<string, unknown>;
const rows = (data: unknown): Row[] => (Array.isArray(data) ? (data as Row[]) : data ? [data as Row] : []);

/**
 * `ops_api.notification_project(p_project)` → one row per member with an email:
 *   project_name, project_slug, user_id, email, feedback, replies (nullable: no saved row), locale
 * `ops_api.notification_account(p_account)` → owner_id, email, project_slug, usage (null: no row says off), locale
 * (`locale` is 'en' or 'de'; older databases without the column read as English.)
 */
export function rpcDirectory(client: RpcClient): Directory {
  async function call(fn: string, args: Record<string, unknown>) {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw Object.assign(new Error(`${fn}: ${error.code ?? 'error'}`), { code: error.code });
    return rows(data);
  }
  return {
    async project(projectId) {
      const list = await call('notification_project', { p_project: projectId });
      const first = list[0];
      if (!first) return null;
      return {
        name: String(first.project_name),
        slug: String(first.project_slug),
        members: list
          .filter((r) => typeof r.email === 'string' && r.user_id)
          .map((r) => ({ userId: String(r.user_id), email: String(r.email), preferences: preferencesOf({ feedback: r.feedback, replies: r.replies }), locale: mailLocale(r.locale) })),
      };
    },
    async account(accountId) {
      const r = (await call('notification_account', { p_account: accountId }))[0];
      if (!r) return null;
      return {
        owner: typeof r.email === 'string' && r.owner_id ? { userId: String(r.owner_id), email: r.email, preferences: preferencesOf({ usage: r.usage }), locale: mailLocale(r.locale) } : null,
        projectSlug: typeof r.project_slug === 'string' ? r.project_slug : null,
      };
    },
  };
}

/** A directory from plain data: tests and scripts. */
export function memoryDirectory(data: { projects?: Record<string, ProjectAudience>; accounts?: Record<string, AccountAudience> }): Directory {
  return {
    project: async (id) => data.projects?.[id] ?? null,
    account: async (id) => data.accounts?.[id] ?? null,
  };
}
