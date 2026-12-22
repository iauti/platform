import { describe, expect, it } from 'vitest';
import { createPlatform, feedback, memoryPlatform, memoryStorage, updates } from '@iauti/platform';
import { platformCloud } from '../src';

const MANIFEST = {
  schemaVersion: 1,
  app: 'demo',
  platforms: { ios: { minimum: '1.0.0', latest: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1' } },
};

function fakeServer() {
  const calls: { method: string; path: string; headers: Record<string, string>; body: unknown }[] = [];
  let reportStatus = 201;
  const fakeFetch = (async (url: string, init: RequestInit = {}): Promise<Response> => {
    const path = new URL(url).pathname.replace('/functions/v1/platform-api', '');
    const headers = init.headers as Record<string, string>;
    calls.push({ method: init.method ?? 'GET', path, headers, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (path === '/v1/manifest') {
      if (headers['if-none-match'] === '"r2"') return new Response(null, { status: 304 });
      return new Response(JSON.stringify(MANIFEST), { status: 200, headers: { etag: '"r2"' } });
    }
    if (path === '/v1/check-in') return new Response(null, { status: 204 });
    if (path === '/v1/reports')
      return new Response(JSON.stringify({ threadToken: 'a'.repeat(48) }), { status: reportStatus });
    if (path.startsWith('/v1/threads/'))
      return new Response(JSON.stringify([{ id: 'r', from: 'team', body: 'hi', at: 'x' }]), { status: 200 });
    return new Response('{}', { status: 404 });
  }) as typeof globalThis.fetch;
  return { fetch: fakeFetch, calls, setReportStatus: (s: number) => (reportStatus = s) };
}

let clock = 1_000_000;
const make = (server: ReturnType<typeof fakeServer>, storage = memoryStorage()) =>
  createPlatform({ app: 'demo', onError: () => {}, now: () => clock })
    .use(memoryPlatform({ platform: 'ios', version: '1.5.0' }, { storage }))
    .use(platformCloud({ key: 'ipk_' + '0'.repeat(36), host: 'https://x.supabase.co/functions/v1/platform-api', fetch: server.fetch }))
    .with(updates())
    .with(feedback());

describe('platformCloud', () => {
  it('loads the manifest with the key, then revalidates with the ETag', async () => {
    const server = fakeServer();
    const ops = make(server);
    await ops.start();
    expect(ops.updates.get()).toMatchObject({ outcome: 'recommended', target: '2.0.0' });
    await ops.refresh();
    const manifestCalls = server.calls.filter((c) => c.path === '/v1/manifest');
    expect(manifestCalls[0]?.headers['x-platform-key']).toMatch(/^ipk_/);
    expect(manifestCalls[1]?.headers['if-none-match']).toBe('"r2"');
    expect(ops.updates.get().outcome).toBe('recommended');
  });

  it('checks in with the version and the update outcome, and identify sends the identity', async () => {
    const server = fakeServer();
    const ops = make(server);
    await ops.start();
    await ops.checkIn();
    await ops.identify({ userId: 'u1', pushToken: 'tok' });
    const checkIns = server.calls.filter((c) => c.path === '/v1/check-in').map((c) => c.body as Record<string, unknown>);
    expect(checkIns[0]).toMatchObject({ app: { id: 'demo', version: '1.5.0' }, update: { outcome: 'recommended' } });
    expect(checkIns.at(-1)).toMatchObject({ identity: { userId: 'u1', pushToken: 'tok' } });
  });

  it('links a report to the install that checks in', async () => {
    const server = fakeServer();
    const ops = make(server);
    await ops.start();
    await ops.checkIn({ force: true });
    await ops.feedback.submit({ kind: 'bug', message: 'It crashed' });
    const checkIn = server.calls.find((c) => c.path === '/v1/check-in')?.body as { installId: string };
    const report = server.calls.find((c) => c.path === '/v1/reports')?.body as { installId?: string; report: object };
    expect(checkIn.installId).toMatch(/^[0-9a-f-]{36}$/);
    expect(report.installId).toBe(checkIn.installId);
    expect(report.report).not.toHaveProperty('installId');
  });

  it('sends reports and keeps them queued on a 5xx', async () => {
    const server = fakeServer();
    server.setReportStatus(503);
    const ops = make(server);
    await ops.start();
    const result = await ops.feedback.submit({ kind: 'bug', message: 'It crashed' });
    expect(result.status).toBe('queued');
    server.setReportStatus(201);
    clock += 120_000; // past the first backoff
    await ops.feedback.flush();
    expect(ops.feedback.pending$.get()).toBe(0);
    expect(server.calls.filter((c) => c.path === '/v1/reports')).toHaveLength(2);
  });
});
