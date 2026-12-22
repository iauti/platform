/**
 * Your own Supabase project as the IAUTI Platform backend: manifest, feedback, reply threads, board.
 * Apply `supabase/platform.sql` first. No dependency on @supabase/supabase-js: pass your client.
 */
import { definePlugin, retryable, type Attachment, type Plugin } from '@iauti/platform';

interface RpcResult<T> {
  data: T | null;
  error: { message: string; code?: string; status?: number } | null;
}
export interface SupabaseLike {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<RpcResult<unknown>>;
  storage?: {
    from(bucket: string): {
      upload(
        path: string,
        body: Uint8Array | ArrayBuffer | Blob,
        options?: { contentType?: string; upsert?: boolean },
      ): PromiseLike<{ data: { path: string } | null; error: { message: string; statusCode?: string } | null }>;
    };
  };
}

export interface SupabasePluginOptions {
  /** Read the manifest from `platform.manifests` (default true). */
  config?: boolean;
  /** Store reports in `platform.reports` with reply threads (default true). */
  feedback?: boolean;
  /** Upload screenshots to this bucket under reports/<id>/ (default 'platform'; false to skip). */
  bucket?: string | false;
  /** Provide the ideas board (default true). */
  board?: boolean;
}

/** Network and 5xx errors are worth retrying; constraint violations are not. */
function check<T>(result: RpcResult<T>, where: string): T | null {
  if (!result.error) return result.data;
  const error = new Error(`supabase ${where}: ${result.error.message}`);
  const code = result.error.code ?? '';
  const status = result.error.status ?? 0;
  if (status === 0 || status >= 500 || status === 429 || code === 'PGRST000') throw retryable(error);
  throw error;
}

function decodeBase64(data: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = data.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0,
    bits = 0,
    index = 0;
  for (const char of clean) {
    buffer = (buffer << 6) | alphabet.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = (buffer >> bits) & 0xff;
    }
  }
  return bytes.subarray(0, index);
}

export function supabase(client: SupabaseLike, options: SupabasePluginOptions = {}): Plugin {
  const { config = true, feedback = true, bucket = 'platform', board = true } = options;
  let app = '';
  const call = async <T>(fn: string, args: Record<string, unknown>) => {
    let result: RpcResult<unknown>;
    try {
      result = await client.rpc(fn, args);
    } catch (err) {
      throw retryable(err);
    }
    return check(result, fn) as T | null;
  };
  return definePlugin({
    name: 'supabase',
    hooks: { onStart: ({ info }) => void (app = info.app) },
    provides: {
      ...(config
        ? {
            configSource: {
              name: 'supabase',
              load: (info) => call<unknown>('platform_manifest', { p_app: info.app }),
            },
          }
        : {}),
      ...(feedback
        ? {
            feedbackSink: {
              name: 'supabase',
              async submit(report) {
                const token = await call<string>('platform_submit_report', { p_report: report });
                return token ? { threadToken: token } : {};
              },
            },
            threadSource: {
              name: 'supabase',
              async messages(token) {
                const rows =
                  (await call<{ id: string; author: 'user' | 'team'; body: string; created_at: string }[]>(
                    'platform_thread_messages',
                    { p_token: token },
                  )) ?? [];
                return rows.map((r) => ({ id: r.id, from: r.author, body: r.body, at: r.created_at }));
              },
              async reply(token, body) {
                await call('platform_thread_reply', { p_token: token, p_body: body });
              },
            },
          }
        : {}),
      ...(bucket && client.storage
        ? {
            attachmentStore: {
              name: 'supabase-storage',
              async upload(attachment: Attachment, report) {
                const path = `reports/${report.id}/${attachment.filename}`;
                const storage = client.storage?.from(bucket);
                if (!storage) throw new Error('supabase storage unavailable');
                const { error } = await storage.upload(path, decodeBase64(attachment.data ?? ''), {
                  contentType: attachment.contentType,
                  upsert: true,
                });
                if (error) throw retryable(new Error(`supabase upload: ${error.message}`));
                return { url: `supabase://${bucket}/${path}` };
              },
            },
          }
        : {}),
      ...(board
        ? {
            boardSource: {
              name: 'supabase',
              async list(voterId) {
                const rows =
                  (await call<
                    { id: string; title: string; body: string | null; status: string; shipped_in: string | null; votes: number; voted: boolean }[]
                  >('platform_board_list', { p_app: app, p_voter: voterId })) ?? [];
                return rows.map((r) => ({
                  id: r.id,
                  title: r.title,
                  ...(r.body ? { body: r.body } : {}),
                  status: r.status as 'open',
                  votes: Number(r.votes),
                  voted: r.voted,
                  ...(r.shipped_in ? { shippedIn: r.shipped_in } : {}),
                }));
              },
              vote: async (id, voter) => void (await call('platform_board_vote', { p_idea: id, p_voter: voter, p_on: true })),
              unvote: async (id, voter) => void (await call('platform_board_vote', { p_idea: id, p_voter: voter, p_on: false })),
              async propose(idea, voter) {
                const id = await call<string>('platform_board_propose', {
                  p_app: app,
                  p_title: idea.title,
                  p_body: idea.body ?? null,
                  p_voter: voter,
                });
                return { id: id ?? '', title: idea.title, status: 'open', votes: 1, voted: true };
              },
            },
          }
        : {}),
    },
  });
}
