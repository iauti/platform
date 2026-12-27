import { describe, expect, it } from 'vitest';
import {
  APNS_PRODUCTION,
  APNS_SANDBOX,
  CredentialsError,
  EXPO_PUSH_URL,
  apnsSender,
  expoSender,
  fcmSender,
  hmacSha256Hex,
  oneSignalSender,
  parseCredentials,
  webhookSender,
} from '../src';
import { HEX, fakeFetch, header, keyPair, outgoing, recipient, verifyJwt } from './support';

const ctx = { sendId: 'send-1', projectSlug: 'my-app', message: { en: { title: 'Update', body: 'Please update.' } } };
const ok = (body: unknown = {}, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('credentials', () => {
  it('webhook: https only, a signing secret made here and shown once', async () => {
    const c = await parseCredentials('webhook', { url: 'https://hooks.example.com/push' });
    expect(c.summary).toEqual({ host: 'hooks.example.com' });
    expect(c.revealOnce?.signingSecret).toMatch(/^whsec_[0-9a-f]{48}$/);
    expect((c.secret as { signingSecret: string }).signingSecret).toBe(c.revealOnce?.signingSecret);
    for (const url of [
      'http://hooks.example.com', 'https://u:p@hooks.example.com', 'nope', '',
      'https://localhost/x', 'https://127.0.0.1/x', 'https://2130706433/x', 'https://10.0.0.5/x', 'https://192.168.1.1/x',
      'https://172.20.0.1/x', 'https://169.254.169.254/x', 'https://[::1]/x', 'https://[fd00::1]/x', 'https://intranet/x', 'https://db.internal/x',
    ])
      await expect(parseCredentials('webhook', { url })).rejects.toEqual(new CredentialsError('webhook.url'));
  });

  it('onesignal and expo', async () => {
    const c = await parseCredentials('onesignal', { appId: '1b8a3e0c-8f1d-4c2a-9b1e-0f3c2d1a4b5c', restApiKey: 'os_v2_app_' + 'x'.repeat(40) });
    expect(c.summary).toEqual({ appId: '1b8a3e0c-8f1d-4c2a-9b1e-0f3c2d1a4b5c' });
    await expect(parseCredentials('onesignal', { appId: 'x', restApiKey: 'y'.repeat(30) })).rejects.toHaveProperty('code', 'onesignal.appId');
    expect((await parseCredentials('expo', {})).summary).toEqual({ accessToken: false });
    expect((await parseCredentials('expo', { accessToken: 'abc' })).summary).toEqual({ accessToken: true });
  });

  it('apns: ids checked, the key imported when saved, the key never in the summary', async () => {
    const { pem } = await keyPair('ec');
    const c = await parseCredentials('apns', { keyId: 'abc123defg', teamId: 'TEAM123456', bundleId: 'com.example.app', p8: pem });
    expect(c.summary).toEqual({ keyId: 'ABC123DEFG', teamId: 'TEAM123456', bundleId: 'com.example.app' });
    expect(JSON.stringify(c.summary)).not.toContain('PRIVATE');
    await expect(parseCredentials('apns', { keyId: 'ABC123DEFG', teamId: 'TEAM123456', bundleId: 'com.example.app', p8: 'junk' })).rejects.toHaveProperty('code', 'apns.p8');
    await expect(parseCredentials('apns', { keyId: 'short', teamId: 'TEAM123456', bundleId: 'b', p8: pem })).rejects.toHaveProperty('code', 'apns.keyId');
  });

  it('fcm: a service account JSON, as text or object', async () => {
    const { pem } = await keyPair('rsa');
    const account = { type: 'service_account', project_id: 'my-app-123', client_email: 'push@my-app-123.iam.gserviceaccount.com', private_key: pem, token_uri: 'https://oauth2.googleapis.com/token' };
    const c = await parseCredentials('fcm', { serviceAccount: JSON.stringify(account) });
    expect(c.summary).toEqual({ projectId: 'my-app-123', clientEmail: account.client_email });
    await expect(parseCredentials('fcm', { serviceAccount: '{' })).rejects.toHaveProperty('code', 'fcm.serviceAccount');
    await expect(parseCredentials('fcm', { serviceAccount: { ...account, token_uri: 'https://evil.example/token' } })).rejects.toHaveProperty('code', 'fcm.serviceAccount');
    await expect(parseCredentials('fcm', { serviceAccount: { ...account, private_key: 'x' } })).rejects.toHaveProperty('code', 'fcm.privateKey');
  });
});

describe('apns', () => {
  it('signs an ES256 token, picks the host by install source, reads dead tokens', async () => {
    const { pem, publicKey } = await keyPair('ec');
    const { fetch, calls } = fakeFetch((c) => (c.url.includes('dead') ? ok({ reason: 'Unregistered' }, 410) : c.url.includes('bad') ? ok({ reason: 'BadDeviceToken' }, 400) : c.url.includes('busy') ? ok({ reason: 'TooManyRequests' }, 429) : new Response(null, { status: 200 })));
    const sender = apnsSender({ keyId: 'KEY1234567', teamId: 'TEAM123456', bundleId: 'com.example.app', p8: pem }, { fetch, now: () => 1_800_000_000_000 });
    const out = await sender.send(
      [
        outgoing(recipient({ installId: 'a', installSource: 'appstore' })),
        outgoing(recipient({ installId: 'b', installSource: 'dev' })),
        outgoing(recipient({ installId: 'c', pushToken: 'dead' })),
        outgoing(recipient({ installId: 'd', pushToken: 'bad' })),
        outgoing(recipient({ installId: 'e', pushToken: 'busy' })),
      ],
      ctx,
    );
    expect(out).toEqual([
      { installId: 'a', status: 'sent' },
      { installId: 'b', status: 'sent' },
      { installId: 'c', status: 'invalid', error: 'Unregistered' },
      { installId: 'd', status: 'invalid', error: 'BadDeviceToken' },
      { installId: 'e', status: 'failed', error: 'TooManyRequests' },
    ]);
    expect(calls[0]!.url).toBe(`${APNS_PRODUCTION}/3/device/${HEX}`);
    expect(calls[1]!.url).toBe(`${APNS_SANDBOX}/3/device/${HEX}`);
    expect(header(calls[0]!, 'apns-topic')).toBe('com.example.app');
    expect(header(calls[0]!, 'apns-push-type')).toBe('alert');
    const jwt = header(calls[0]!, 'authorization')!.replace('bearer ', '');
    const v = await verifyJwt(jwt, publicKey, 'ES256');
    expect(v).toMatchObject({ ok: true, header: { alg: 'ES256', kid: 'KEY1234567' }, claims: { iss: 'TEAM123456', iat: 1_800_000_000 } });
    // One token for the whole batch (Apple refuses refreshing it too often).
    expect(new Set(calls.map((c) => header(c, 'authorization'))).size).toBe(1);
    expect(JSON.parse(calls[0]!.body)).toEqual({
      aps: { alert: { title: 'Update', body: 'Please update.' }, sound: 'default' },
      iauti: { type: 'update', target: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1' },
      // expo-notifications reads a remote notification's data from `body` only.
      body: { iauti: { type: 'update', target: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1' } },
    });
  });

  it('a network error fails only that device', async () => {
    const { pem } = await keyPair('ec');
    const { fetch } = fakeFetch(() => {
      throw Object.assign(new TypeError('fetch failed'), { name: 'TypeError' });
    });
    const out = await apnsSender({ keyId: 'KEY1234567', teamId: 'TEAM123456', bundleId: 'b', p8: pem }, { fetch }).send([outgoing(recipient())], ctx);
    expect(out[0]).toMatchObject({ status: 'failed' });
  });
});

describe('fcm', () => {
  it('gets an OAuth token once, sends data as strings, reads UNREGISTERED', async () => {
    const { pem, publicKey } = await keyPair('rsa');
    const { fetch, calls } = fakeFetch((c) => {
      if (c.url.startsWith('https://oauth2')) return ok({ access_token: 'ya29.token', expires_in: 3599 });
      const token = JSON.parse(c.body).message.token;
      if (token === 'dead') return ok({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }, 404);
      if (token === 'busy') return ok({ error: { status: 'UNAVAILABLE' } }, 503);
      return ok({ name: 'projects/p/messages/1' });
    });
    const sender = fcmSender({ projectId: 'my-app-123', clientEmail: 'push@x.iam', privateKey: pem, tokenUri: 'https://oauth2.googleapis.com/token' }, { fetch });
    const android = (id: string, pushToken: string) => outgoing(recipient({ installId: id, pushToken, tokenType: 'fcm', platform: 'android', provider: 'fcm', storeUrl: 'market://details?id=x' }));
    expect(await sender.send([android('a', 'tok'), android('b', 'dead'), android('c', 'busy')], ctx)).toEqual([
      { installId: 'a', status: 'sent' },
      { installId: 'b', status: 'invalid', error: 'UNREGISTERED' },
      { installId: 'c', status: 'failed', error: 'UNAVAILABLE' },
    ]);
    await sender.send([android('d', 'tok')], ctx);
    expect(calls.filter((c) => c.url.startsWith('https://oauth2'))).toHaveLength(1);
    const assertion = new URLSearchParams(calls[0]!.body).get('assertion')!;
    expect(await verifyJwt(assertion, publicKey, 'RS256')).toMatchObject({ ok: true, claims: { iss: 'push@x.iam', aud: 'https://oauth2.googleapis.com/token', scope: 'https://www.googleapis.com/auth/firebase.messaging' } });
    const send = calls[1]!;
    expect(send.url).toBe('https://fcm.googleapis.com/v1/projects/my-app-123/messages:send');
    expect(header(send, 'authorization')).toBe('Bearer ya29.token');
    const message = JSON.parse(send.body).message;
    expect(message.notification).toEqual({ title: 'Update', body: 'Please update.' });
    expect(JSON.parse(message.data.iauti)).toEqual({ type: 'update', target: '2.0.0', storeUrl: 'market://details?id=x' });
  });

  it('a refused OAuth token fails the batch with its code', async () => {
    const { pem } = await keyPair('rsa');
    const { fetch } = fakeFetch(() => ok({ error: 'invalid_grant' }, 400));
    const sender = fcmSender({ projectId: 'p-12345', clientEmail: 'a@b', privateKey: pem, tokenUri: 'https://oauth2.googleapis.com/token' }, { fetch });
    await expect(sender.send([outgoing(recipient())], ctx)).rejects.toHaveProperty('code', 'oauth_400');
  });
});

describe('expo', () => {
  it('sends in chunks of 100 and reads DeviceNotRegistered', async () => {
    const { fetch, calls } = fakeFetch((c) => ok({ data: JSON.parse(c.body).map((m: { to: string }) => (m.to.includes('dead') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: 'x' })) }));
    const items = Array.from({ length: 150 }, (_, i) => outgoing(recipient({ installId: `i${i}`, pushToken: `ExponentPushToken[${i === 7 ? 'dead' : i}]`, tokenType: 'expo', provider: 'expo' })));
    const out = await expoSender({ accessToken: 'expo-secret' }, { fetch }).send(items, ctx);
    expect(calls.map((c) => JSON.parse(c.body).length)).toEqual([100, 50]);
    expect(calls[0]!.url).toBe(EXPO_PUSH_URL);
    expect(header(calls[0]!, 'authorization')).toBe('Bearer expo-secret');
    expect(out.filter((r) => r.status === 'sent')).toHaveLength(149);
    expect(out[7]).toEqual({ installId: 'i7', status: 'invalid', error: 'DeviceNotRegistered' });
    expect(JSON.parse(calls[0]!.body)[0].data).toEqual({ iauti: { type: 'update', target: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1' } });
  });

  it('a refused request fails the chunk', async () => {
    const { fetch } = fakeFetch(() => ok({ errors: [{ code: 'PUSH_TOO_MANY' }] }, 429));
    expect(await expoSender({ accessToken: null }, { fetch }).send([outgoing(recipient({ tokenType: 'expo' }))], ctx)).toEqual([{ installId: 'install-0001', status: 'failed', error: '429' }]);
  });
});

describe('webhook', () => {
  it('posts a signed batch the customer can verify', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(null, { status: 204 }));
    const secret = { url: 'https://hooks.example.com/push', signingSecret: 'whsec_test' };
    const out = await webhookSender(secret, { fetch, now: () => Date.UTC(2026, 11, 26) }).send([outgoing(recipient({ userId: 'user-7' }))], ctx);
    expect(out).toEqual([{ installId: 'install-0001', status: 'sent' }]);
    const call = calls[0]!;
    expect(header(call, 'x-iauti-signature')).toBe(`sha256=${await hmacSha256Hex('whsec_test', call.body)}`);
    expect(header(call, 'x-iauti-delivery')).toBe(`send-1:${'f'.repeat(16)}`);
    expect(call.init.redirect).toBe('manual');
    const body = JSON.parse(call.body);
    expect(body).toMatchObject({ type: 'iauti.update_reminder', sendId: 'send-1', app: 'my-app', sentAt: '2026-12-26T00:00:00.000Z', message: ctx.message });
    expect(body.recipients).toEqual([
      { installHash: 'f'.repeat(64), userId: 'user-7', pushToken: HEX, tokenType: 'apns', platform: 'ios', version: '1.0.0', target: '2.0.0', storeUrl: 'https://apps.apple.com/app/id1', locale: 'de-AT', title: 'Update', body: 'Please update.' },
    ]);
    // The raw install id never leaves the platform.
    expect(call.body).not.toContain('install-0001');
  });

  it('a non-2xx answer or a redirect fails the batch', async () => {
    for (const status of [500, 302]) {
      const { fetch } = fakeFetch(() => new Response(null, { status, headers: status === 302 ? { location: 'https://x' } : {} }));
      expect((await webhookSender({ url: 'https://h', signingSecret: 's' }, { fetch }).send([outgoing(recipient())], ctx))[0]).toEqual({ installId: 'install-0001', status: 'failed', error: String(status) });
    }
  });

  it('batches of 500', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(null, { status: 200 }));
    await webhookSender({ url: 'https://h', signingSecret: 's' }, { fetch }).send(Array.from({ length: 501 }, (_, i) => outgoing(recipient({ installId: `i${i}` }))), ctx);
    expect(calls.map((c) => JSON.parse(c.body).recipients.length)).toEqual([500, 1]);
  });
});

describe('onesignal', () => {
  it('targets users by external_id, others by token, and reports unknown aliases', async () => {
    const { fetch, calls } = fakeFetch((c) => (JSON.parse(c.body).include_aliases ? ok({ id: 'n1', errors: { invalid_aliases: { external_id: ['user-2'] } } }) : ok({ id: 'n2' })));
    const sender = oneSignalSender({ appId: 'app-uuid', restApiKey: 'rest-key' }, { fetch });
    const out = await sender.send(
      [
        outgoing(recipient({ installId: 'u1', userId: 'user-1' })),
        outgoing(recipient({ installId: 'u2', userId: 'user-2' })),
        outgoing(recipient({ installId: 't1' })),
        outgoing(recipient({ installId: 't2', tokenType: 'fcm', platform: 'android', pushToken: 'fcm-token' })),
        outgoing(recipient({ installId: 'x1', tokenType: 'expo', pushToken: 'ExponentPushToken[a]' })),
      ],
      ctx,
    );
    expect(Object.fromEntries(out.map((r) => [r.installId, r.error ?? r.status]))).toEqual({ u1: 'sent', u2: 'not_subscribed', t1: 'sent', t2: 'sent', x1: 'needs_user_id' });
    expect(header(calls[0]!, 'authorization')).toBe('Key rest-key');
    const [byUser, byToken] = calls.map((c) => JSON.parse(c.body));
    expect(byUser).toMatchObject({ app_id: 'app-uuid', target_channel: 'push', include_aliases: { external_id: ['user-1', 'user-2'] }, headings: { en: 'Update' }, contents: { en: 'Please update.' }, data: { iauti: { type: 'update' } } });
    expect(byToken).toMatchObject({ include_ios_tokens: [HEX], include_android_reg_ids: ['fcm-token'] });
    // Never marks tokens invalid: they belong to the customer's OneSignal app.
    expect(out.some((r) => r.status === 'invalid')).toBe(false);
  });

  it('one notification per distinct text', async () => {
    const { fetch, calls } = fakeFetch(() => ok({ id: 'n' }));
    await oneSignalSender({ appId: 'a', restApiKey: 'k' }, { fetch }).send(
      [outgoing(recipient({ installId: 'a', userId: 'u1' }), 'Hallo'), outgoing(recipient({ installId: 'b', userId: 'u2' }), 'Hello'), outgoing(recipient({ installId: 'c', userId: 'u3' }), 'Hallo')],
      ctx,
    );
    expect(calls.map((c) => JSON.parse(c.body).include_aliases.external_id)).toEqual([['u1', 'u3'], ['u2']]);
  });
});
