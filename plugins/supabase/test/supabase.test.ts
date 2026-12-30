import { describe, expect, it } from 'vitest';
import { board, createPlatform, feedback, isRetryable, memoryPlatform, updates } from '@iauti/platform';
import { supabase, type SupabaseLike } from '../src';

function fakeClient(fail?: { status: number }) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const uploads: string[] = [];
  const client: SupabaseLike = {
    rpc: async (fn, args = {}) => {
      calls.push({ fn, args });
      if (fail) return { data: null, error: { message: 'down', status: fail.status } };
      switch (fn) {
        case 'platform_manifest':
          return { data: { schemaVersion: 1, platforms: { ios: { latest: '2.0.0' } } }, error: null };
        case 'platform_submit_report':
          return { data: 'secret-token', error: null };
        case 'platform_thread_messages':
          return { data: [{ id: '1', author: 'team', body: 'Fixed in 2.0', created_at: '2026-12-23T00:00:00Z' }], error: null };
        case 'platform_board_list':
          return { data: [{ id: 'i1', title: 'Dark mode', body: null, status: 'planned', shipped_in: null, votes: '3', voted: false }], error: null };
        default:
          return { data: null, error: null };
      }
    },
    storage: { from: () => ({ upload: async (path) => (uploads.push(path), { data: { path }, error: null }) }) },
  };
  return { client, calls, uploads };
}

const make = (client: SupabaseLike) =>
  createPlatform({ app: 'suitcase', onError: () => {} })
    .use(memoryPlatform({ platform: 'ios', version: '1.0.0' }))
    .use(supabase(client))
    .with(updates())
    .with(feedback())
    .with(board());

describe('supabase plugin', () => {
  it('reads the manifest, stores reports with attachments, reads threads and the board', async () => {
    const { client, calls, uploads } = fakeClient();
    const ops = make(client);
    expect((await ops.start()).source).toBe('remote');
    expect(ops.updates.get()).toMatchObject({ outcome: 'recommended', target: '2.0.0' });

    const result = await ops.feedback.submit({ message: 'hi', attachments: [{ filename: 's.jpg', contentType: 'image/jpeg', data: 'AQID' }] });
    expect(result).toMatchObject({ status: 'sent', threadToken: 'secret-token' });
    expect(uploads[0]).toMatch(/^reports\/.+\/s\.jpg$/);
    const sent = calls.find((c) => c.fn === 'platform_submit_report')?.args.p_report as { attachments: { url: string; data: null }[] };
    expect(sent.attachments[0]).toMatchObject({ data: null, url: expect.stringMatching(/^supabase:\/\/platform\/reports\//) });

    expect(await ops.feedback.messages('secret-token')).toEqual([{ id: '1', from: 'team', body: 'Fixed in 2.0', at: '2026-12-23T00:00:00Z' }]);
    const ideas = await ops.board.refresh();
    expect(ideas[0]).toMatchObject({ id: 'i1', votes: 3, status: 'planned' });
    expect(await ops.board.vote('i1')).toBe(true);
    const vote = calls.find((c) => c.fn === 'platform_board_vote');
    expect(vote?.args).toMatchObject({ p_idea: 'i1', p_on: true, p_voter: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  it('queues reports when Supabase is down', async () => {
    const { client } = fakeClient({ status: 503 });
    const ops = make(client);
    await ops.start();
    expect((await ops.feedback.submit({ message: 'hi' })).status).toBe('queued');
  });

  it('a 4xx is final', async () => {
    const { client } = fakeClient({ status: 400 });
    const ops = make(client);
    await ops.start();
    expect((await ops.feedback.submit({ message: 'hi' })).status).toBe('failed');
  });
});

describe('supabase plugin parts', () => {
  const report = { id: 'report-0001', message: 'hi' } as never;
  const shot = { filename: 's.jpg', contentType: 'image/jpeg', data: 'AQID' } as never;

  it('leaves out what the options turn off', () => {
    const { client } = fakeClient();
    const p = supabase(client, { config: false, feedback: false, bucket: false, board: false }).provides ?? {};
    expect(p.configSource).toBeUndefined();
    expect(p.feedbackSink).toBeUndefined();
    expect(p.attachmentStore).toBeUndefined();
    expect(supabase({ rpc: client.rpc }).provides?.attachmentStore).toBeUndefined(); // no storage client
  });

  it('uploads the decoded bytes into the bucket, and a failed upload is retried later', async () => {
    let body: Uint8Array | undefined;
    let bucket = '';
    const client: SupabaseLike = {
      rpc: async () => ({ data: null, error: null }),
      storage: { from: (b) => ((bucket = b), { upload: async (path, bytes) => ((body = bytes as Uint8Array), { data: { path }, error: null }) }) },
    };
    const store = supabase(client, { bucket: 'shots' }).provides!.attachmentStore!;
    expect(await store.upload(shot, report)).toEqual({ url: 'supabase://shots/reports/report-0001/s.jpg' });
    expect(bucket).toBe('shots');
    expect(Array.from(body!)).toEqual([1, 2, 3]);

    const failing: SupabaseLike = { rpc: client.rpc, storage: { from: () => ({ upload: async () => ({ data: null, error: { message: 'quota' } }) }) } };
    expect(isRetryable(await supabase(failing).provides!.attachmentStore!.upload(shot, report).catch((e: unknown) => e))).toBe(true);
  });

  it('rate limits and network errors are retried later; a thrown rpc too', async () => {
    const sinkOf = (client: SupabaseLike) => {
      const s = supabase(client).provides!.feedbackSink!;
      return Array.isArray(s) ? s[0]! : s;
    };
    expect(isRetryable(await sinkOf(fakeClient({ status: 429 }).client).submit(report).catch((e: unknown) => e))).toBe(true);
    expect(isRetryable(await sinkOf(fakeClient({ status: 0 }).client).submit(report).catch((e: unknown) => e))).toBe(true);
    const throwing: SupabaseLike = { rpc: async () => Promise.reject(new TypeError('fetch failed')) };
    expect(isRetryable(await sinkOf(throwing).submit(report).catch((e: unknown) => e))).toBe(true);
    expect(isRetryable(await sinkOf(fakeClient({ status: 403 }).client).submit(report).catch((e: unknown) => e))).toBe(false);
  });

  it('replies go to the thread by token', async () => {
    const { client, calls } = fakeClient();
    await supabase(client).provides!.threadSource!.reply('secret-token', 'Thanks!');
    expect(calls.at(-1)).toEqual({ fn: 'platform_thread_reply', args: { p_token: 'secret-token', p_body: 'Thanks!' } });
  });
});
