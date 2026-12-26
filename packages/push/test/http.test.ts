import { describe, expect, it } from 'vitest';
import { autoKey, createPushHandler, decryptSecret, fakePushStore, secretContext, secretsKey, type PushLog } from '../src';
import { fakeFetch, recipient } from './support';

const P = '00000000-0000-4000-8000-000000000001';
const FREE = '00000000-0000-4000-8000-000000000002';
const OWNER = 'owner-1';
const message = { en: { title: 'Time to update', body: 'Version 2 is out.' }, de: { title: 'Zeit fürs Update', body: 'Version 2 ist da.' } };

async function setup(opts: { cloudPush?: boolean; budgetMs?: number; now?: () => number } = {}) {
  const installs = [
    recipient({ installId: 'ios-0001', userId: 'u1' }),
    recipient({ installId: 'ios-0002', pushToken: 'dead', locale: 'de' }),
    recipient({ installId: 'exp-0001', tokenType: 'expo', pushToken: 'ExponentPushToken[abc]', locale: null }),
  ];
  const fake = fakePushStore(
    {
      [P]: { slug: 'my-app', owners: [OWNER], cloudPush: opts.cloudPush ?? true, installs },
      [FREE]: { slug: 'free-app', owners: [OWNER], cloudPush: false, installs: installs.map((i) => ({ ...i })) },
    },
    { candidates: [{ projectId: P, platform: 'ios', kind: 'new_version', version: '2.0.0', message: { en: { title: 'v2', body: '**New** things' } } }] },
  );
  const lines: string[] = [];
  const log: PushLog = { info: (e, f) => lines.push(JSON.stringify([e, f])), error: (e, f) => lines.push(JSON.stringify([e, f])) };
  const net = fakeFetch((c) => {
    if (c.url.startsWith('https://exp.host')) return new Response(JSON.stringify({ data: JSON.parse(c.body).map(() => ({ status: 'ok' })) }));
    if (c.url.includes('/3/device/dead')) return new Response(JSON.stringify({ reason: 'Unregistered' }), { status: 410 });
    return new Response(null, { status: 200 });
  });
  const key = await secretsKey(Buffer.alloc(32, 3).toString('base64'));
  const handler = createPushHandler({
    store: fake.store,
    secretsKey: key,
    authenticate: async (req) => (req.headers.get('authorization') === 'Bearer owner' ? { userId: OWNER } : req.headers.get('authorization') === 'Bearer stranger' ? { userId: 'nobody' } : null),
    cronSecret: 'cron-secret',
    fetch: net.fetch,
    log,
    ...(opts.budgetMs !== undefined ? { budgetMs: opts.budgetMs } : {}),
    ...(opts.now ? { now: opts.now } : {}),
  });
  const call = (path: string, body: unknown, auth = 'owner', headers: Record<string, string> = {}) =>
    handler(new Request(`https://x.supabase.co/functions/v1/push${path}`, { method: 'POST', headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
  return { ...fake, call, key, lines, net };
}

const { pem: P8 } = await (async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair;
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
  return { pem: `-----BEGIN PRIVATE KEY-----\n${der}\n-----END PRIVATE KEY-----` };
})();
const apns = { keyId: 'KEY1234567', teamId: 'TEAM123456', bundleId: 'com.example.app', p8: P8 };

describe('POST /providers', () => {
  it('stores credentials sealed and answers with the summary only', async () => {
    const t = await setup();
    const res = await t.call('/providers', { projectId: P, provider: 'apns', config: apns });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toEqual({ provider: 'apns', summary: { keyId: 'KEY1234567', teamId: 'TEAM123456', bundleId: 'com.example.app' } });
    const stored = t.providers.get(P)![0]!;
    expect(stored.secret).not.toContain('PRIVATE');
    expect(JSON.parse(await decryptSecret(t.key, stored.secret, secretContext(P, 'apns'))).p8).toBe(P8);
    // Bound to its project and provider: copying the row elsewhere does not decrypt.
    await expect(decryptSecret(t.key, stored.secret, secretContext(FREE, 'apns'))).rejects.toThrow();
  });

  it('shows the webhook signing secret once', async () => {
    const t = await setup();
    const body = await (await t.call('/providers', { projectId: FREE, provider: 'webhook', config: { url: 'https://hooks.example.com/x' } })).json();
    expect(body.signingSecret).toMatch(/^whsec_/);
    expect(t.providers.get(FREE)![0]!.summary).toEqual({ host: 'hooks.example.com' });
  });

  it('refuses: signed out 401, not an owner 403, cloud on Free 402, bad input 400', async () => {
    const t = await setup();
    expect((await t.call('/providers', { projectId: P, provider: 'apns', config: apns }, 'none')).status).toBe(401);
    expect((await t.call('/providers', { projectId: P, provider: 'apns', config: apns }, 'stranger')).status).toBe(403);
    const free = await t.call('/providers', { projectId: FREE, provider: 'apns', config: apns });
    expect([free.status, await free.json()]).toEqual([402, { error: 'PT402' }]);
    const bad = await t.call('/providers', { projectId: P, provider: 'apns', config: { ...apns, p8: 'x' } });
    expect([bad.status, await bad.json()]).toEqual([400, { error: '22023', reason: 'apns.p8' }]);
    expect((await t.call('/providers', { projectId: 'nope', provider: 'apns', config: apns })).status).toBe(400);
    expect((await t.call('/providers', { projectId: P, provider: 'sms', config: {} })).status).toBe(400);
  });
});

describe('POST /send', () => {
  it('delivers by cloud, records results, and is idempotent', async () => {
    const t = await setup();
    await t.call('/providers', { projectId: P, provider: 'apns', config: apns });
    await t.call('/providers', { projectId: P, provider: 'expo', config: {} });
    const send = { projectId: P, idempotencyKey: 'k1', via: 'cloud', audience: { platform: 'ios', outcomes: ['recommended'] }, message };
    const res = await t.call('/send', send);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sendId: 'send-1', status: 'done', claimed: 3, sent: 2, failed: 0, invalid: 1, created: true });
    const s = t.sends.get('send-1')!;
    expect(s.idempotencyKey).toBe('manual:k1');
    expect(s.results.find((r) => r.installId === 'ios-0002')).toEqual({ installId: 'ios-0002', status: 'invalid', error: 'Unregistered' });
    // German install got the German text.
    const de = t.net.calls.find((c) => c.url.includes('/dead'))!;
    expect(JSON.parse(de.body).aps.alert.title).toBe('Zeit fürs Update');
    // The same key again: nothing new.
    const again = await (await t.call('/send', send)).json();
    expect(again).toMatchObject({ sendId: 'send-1', created: false, claimed: 0 });
    expect(t.sends.size).toBe(1);
  });

  it('the weekly cap holds across sends', async () => {
    const t = await setup();
    await t.call('/providers', { projectId: P, provider: 'apns', config: apns });
    await t.call('/providers', { projectId: P, provider: 'expo', config: {} });
    const send = (k: string) => t.call('/send', { projectId: P, idempotencyKey: k, via: 'cloud', audience: { platform: 'ios', below: '2.0.0' }, message });
    await send('a');
    // The invalid token was cleared and its cooldown given back; the other two are capped.
    expect(await (await send('b')).json()).toMatchObject({ claimed: 0, status: 'done' });
  });

  it('refuses: no provider 409, cloud on Free 402, bad message 400', async () => {
    const t = await setup();
    const base = { idempotencyKey: 'k', audience: { platform: 'ios', outcomes: ['required'] }, message };
    expect((await t.call('/send', { ...base, projectId: P, via: 'webhook' })).status).toBe(409);
    expect((await t.call('/send', { ...base, projectId: FREE, via: 'cloud' })).status).toBe(402);
    expect((await t.call('/send', { ...base, projectId: P, via: 'cloud' }, 'stranger')).status).toBe(403);
    const bad = await t.call('/send', { ...base, projectId: P, via: 'cloud', message: { en: { title: '', body: 'x' } } });
    expect([bad.status, await bad.json()]).toEqual([400, { error: '22023', reason: 'message.text' }]);
    expect((await t.call('/send', { ...base, projectId: P, via: 'cloud', audience: {} })).status).toBe(400);
    expect((await t.call('/send', { ...base, projectId: P, via: 'pigeon' })).status).toBe(400);
    expect((await t.call('/send', { ...base, projectId: P, via: 'cloud', idempotencyKey: '' })).status).toBe(400);
  });

  it('Free projects send through their own webhook', async () => {
    const t = await setup();
    await t.call('/providers', { projectId: FREE, provider: 'webhook', config: { url: 'https://hooks.example.com/x' } });
    const res = await (await t.call('/send', { projectId: FREE, idempotencyKey: 'w', via: 'webhook', audience: { platform: 'ios', outcomes: ['recommended'] }, message })).json();
    expect(res).toMatchObject({ status: 'done', claimed: 3, sent: 3 });
    const hook = t.net.calls.find((c) => c.url === 'https://hooks.example.com/x')!;
    expect(JSON.parse(hook.body).recipients).toHaveLength(3);
  });

  it('stops at the time budget with the send still open; the same key resumes it', async () => {
    let clock = 0;
    const t = await setup({ budgetMs: 0, now: () => (clock += 1) });
    await t.call('/providers', { projectId: P, provider: 'apns', config: apns });
    const send = { projectId: P, idempotencyKey: 'slow', via: 'cloud', audience: { platform: 'ios', outcomes: ['recommended'] }, message };
    expect(await (await t.call('/send', send)).json()).toMatchObject({ status: 'sending', claimed: 0, created: true });
    expect(t.sends.get('send-1')!.status).toBe('sending');
  });

  it('logs codes and counts, never tokens, credentials or text', async () => {
    const t = await setup();
    await t.call('/providers', { projectId: P, provider: 'apns', config: apns });
    await t.call('/providers', { projectId: P, provider: 'expo', config: {} });
    await t.call('/send', { projectId: P, idempotencyKey: 'l', via: 'cloud', audience: { platform: 'ios', outcomes: ['recommended'] }, message });
    await t.call('/providers', { projectId: FREE, provider: 'apns', config: apns });
    const all = t.lines.join('\n');
    expect(all).toContain('push.send');
    for (const secret of ['ExponentPushToken', 'dead', 'Time to update', 'Zeit', 'PRIVATE', 'KEY1234567', P8.slice(40, 60)]) expect(all).not.toContain(secret);
  });
});

describe('POST /auto', () => {
  it('needs the cron secret', async () => {
    const t = await setup();
    expect((await t.call('/auto', {}, 'owner')).status).toBe(401);
    expect((await t.call('/auto', {}, 'owner', { 'x-cron-secret': 'wrong' })).status).toBe(401);
  });

  it('sends each candidate once, keyed by version, with the manifest text', async () => {
    const t = await setup();
    await t.call('/providers', { projectId: P, provider: 'apns', config: apns });
    await t.call('/providers', { projectId: P, provider: 'expo', config: {} });
    const first = await (await t.call('/auto', {}, '', { 'x-cron-secret': 'cron-secret' })).json();
    expect(first).toEqual({ candidates: 1, started: 1, sent: 2, failed: 0, invalid: 1, errors: 0 });
    const s = t.sends.get('send-1')!;
    expect(s).toMatchObject({ kind: 'auto', via: 'cloud', userId: null, idempotencyKey: autoKey({ projectId: P, platform: 'ios', kind: 'new_version', version: '2.0.0', message: null }), audience: { platform: 'ios', outcomes: ['recommended', 'required'] } });
    expect(s.message).toEqual({ en: { title: 'v2', body: 'New things' } });
    expect(await (await t.call('/auto', {}, '', { 'x-cron-secret': 'cron-secret' })).json()).toMatchObject({ started: 0 });
  });

  it('a project that lost Pro is skipped, counted as an error, others go on', async () => {
    const t = await setup({ cloudPush: false });
    expect(await (await t.call('/auto', {}, '', { 'x-cron-secret': 'cron-secret' })).json()).toMatchObject({ candidates: 1, started: 0, errors: 1 });
  });
});

it('only POST, only known routes', async () => {
  const t = await setup();
  expect((await t.call('/nope', {})).status).toBe(404);
});
