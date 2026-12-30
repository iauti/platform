import { describe, expect, it } from 'vitest';
import { createPlatform, feedback, memoryPlatform, memoryStorage, updates } from '@iauti/platform';
import { cloudAttachments, PLATFORM_CLOUD_HOST, platformCloud } from '../src';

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
    .use(memoryPlatform({ platform: 'ios', version: '1.5.0', installSource: 'testflight' }, { storage }))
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

  it('keeps a rate-limited report (429) queued and drops one the API refuses as too large (413)', async () => {
    const server = fakeServer();
    server.setReportStatus(429);
    const ops = make(server);
    await ops.start();
    expect((await ops.feedback.submit({ kind: 'bug', message: 'Slow down' })).status).toBe('queued');
    expect(ops.feedback.pending$.get()).toBe(1);
    server.setReportStatus(413);
    clock += 120_000;
    await ops.feedback.flush();
    expect(ops.feedback.pending$.get()).toBe(0);
  });

  it('sends the install source with the report and only attachments the API takes', async () => {
    const server = fakeServer();
    const ops = make(server);
    await ops.start();
    const png = { filename: 's.png', contentType: 'image/png', data: 'iVBORw0KGgo=' };
    await ops.feedback.submit({
      kind: 'bug',
      message: 'With files',
      attachments: [png, { filename: 'log.txt', contentType: 'text/plain', data: 'aGk=' }],
    });
    const sent = server.calls.find((c) => c.path === '/v1/reports')?.body as {
      report: { app: Record<string, unknown>; attachments: { filename: string }[] };
    };
    expect(sent.report.app).toMatchObject({ platform: 'ios', installSource: 'testflight' });
    expect(sent.report.attachments.map((a) => a.filename)).toEqual(['s.png']);
  });
});

describe('host', () => {
  const urlsFrom = async (host?: string) => {
    const urls: string[] = [];
    const fetch = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify(MANIFEST), { status: 200 });
    }) as typeof globalThis.fetch;
    const ops = createPlatform({ app: 'demo', onError: () => {} })
      .use(memoryPlatform({ platform: 'ios', version: '1.5.0' }))
      .use(platformCloud({ key: 'ipk_' + '0'.repeat(36), ...(host ? { host } : {}), fetch, presence: false }))
      .with(updates());
    await ops.start();
    return urls;
  };

  it('defaults to IAUTI Platform Cloud on its own domain', async () => {
    expect(PLATFORM_CLOUD_HOST).toBe('https://api.iautilabs.com/functions/v1/platform-api');
    expect(await urlsFrom()).toContain('https://api.iautilabs.com/functions/v1/platform-api/v1/manifest');
  });

  it('takes a self-hosted host, without its trailing slash', async () => {
    expect(await urlsFrom('https://abc.supabase.co/functions/v1/platform-api/')).toContain(
      'https://abc.supabase.co/functions/v1/platform-api/v1/manifest',
    );
  });
});

describe('cloudAttachments', () => {
  it('keeps at most three images of up to 5 MB', () => {
    const img = (n: number, bytes = 10) => ({ filename: `${n}.jpg`, contentType: 'image/jpeg', data: 'A'.repeat(Math.ceil((bytes * 4) / 3)) });
    const big = img(9, 5 * 1024 * 1024 + 10);
    const linked = { filename: 'l.png', contentType: 'IMAGE/PNG', data: null, url: 'https://x.test/l.png' };
    expect(cloudAttachments([big, img(1), linked, img(2), img(3)]).map((a) => a.filename)).toEqual(['1.jpg', 'l.png', '2.jpg']);
  });
});
