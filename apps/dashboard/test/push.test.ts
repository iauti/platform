import { describe, expect, it } from 'vitest';
import {
  PROVIDER_INFO,
  audienceFromForm,
  audienceLabel,
  autoSettingsFromForm,
  callPush,
  countLine,
  countOf,
  defaultMessage,
  manifestPlatforms,
  messageFromForm,
  overviewOf,
  providerConfigFromForm,
  pushDbError,
  pushErrorMessage,
  summaryLine,
  viaOptions,
} from '../src/lib/push';

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

const ctx = (respond: () => Response, calls: [string, RequestInit][] = []) => ({
  supabaseUrl: 'https://x.supabase.co/',
  anonKey: 'anon',
  accessToken: 'jwt',
  fetch: (async (url: string, init: RequestInit) => (calls.push([url, init]), respond())) as unknown as typeof fetch,
});

describe('push reminders (dashboard)', () => {
  it('posts to the push function as the user and turns refusals into sentences', async () => {
    const calls: [string, RequestInit][] = [];
    const ok = await callPush('providers', { projectId: 'p', provider: 'webhook', config: { url: 'https://h' } }, ctx(() => new Response(JSON.stringify({ provider: 'webhook', signingSecret: 'whsec_x' }), { status: 201 }), calls));
    expect(ok).toEqual({ ok: true, data: { provider: 'webhook', signingSecret: 'whsec_x' } });
    expect(calls[0]![0]).toBe('https://x.supabase.co/functions/v1/push/providers');
    expect((calls[0]![1].headers as Record<string, string>).authorization).toBe('Bearer jwt');

    const refused = (status: number, body: unknown) => callPush('send', {}, ctx(() => new Response(JSON.stringify(body), { status })));
    expect(await refused(402, { error: 'PT402' })).toEqual({ ok: false, error: expect.stringContaining('Pro') });
    expect(await refused(400, { error: '22023', reason: 'apns.p8' })).toEqual({ ok: false, error: expect.stringContaining('.p8') });
    expect(await refused(409, { error: 'PT409' })).toEqual({ ok: false, error: 'Set up that provider first.' });
    expect(await refused(401, {})).toEqual({ ok: false, error: 'Sign in again.' });
    expect(await refused(500, { error: 'internal error' })).toEqual({ ok: false, error: 'Push is unavailable right now. Try again.' });
    expect(await callPush('send', {}, { ...ctx(() => new Response()), fetch: (async () => { throw new Error('down'); }) as unknown as typeof fetch })).toEqual({ ok: false, error: 'Could not reach the server. Try again.' });
    expect(pushDbError({ code: '22023', message: 'audience.below_above_latest' })).toMatch(/above the latest/);
    expect(pushDbError(null)).toBeNull();
    expect(pushErrorMessage('nonsense')).toBe('That did not work. Try again.');
  });

  it('reads the provider forms by their declared fields only', () => {
    expect(providerConfigFromForm('apns', form({ keyId: ' KEY1234567 ', teamId: 'T', bundleId: 'b', p8: 'pem', extra: 'ignored' }))).toEqual({ keyId: 'KEY1234567', teamId: 'T', bundleId: 'b', p8: 'pem' });
    expect(providerConfigFromForm('expo', form({}))).toEqual({ accessToken: '' });
    expect(Object.values(PROVIDER_INFO).filter((p) => p.cloud).length).toBe(3);
  });

  it('summaries say what is configured, never a secret', () => {
    expect(summaryLine('apns', { keyId: 'KEY1234567', teamId: 'TEAM123456', bundleId: 'com.x' })).toBe('Configured: key id KEY1234567, team TEAM123456, com.x');
    expect(summaryLine('webhook', { host: 'hooks.example.com' })).toBe('Configured: posts to hooks.example.com');
    expect(summaryLine('expo', { accessToken: true })).toBe('Configured, with an access token');
    expect(summaryLine('fcm', null)).toBe('Configured: project …');
  });

  it('audience and message from the compose form', () => {
    expect(audienceFromForm(form({ platform: 'ios', recommended: 'on', below: ' 2.4 ' }))).toEqual({ platform: 'ios', outcomes: ['recommended'], below: '2.4' });
    expect(audienceFromForm(form({ platform: 'android' }))).toEqual({ platform: 'android' });
    expect(messageFromForm(form({ locales: 'en,de,ro', 'title:en': 'Update', 'body:en': 'Now.', 'title:de': 'Update', 'body:de': 'Jetzt.' }))).toEqual({
      message: { en: { title: 'Update', body: 'Now.' }, de: { title: 'Update', body: 'Jetzt.' } },
      problem: null,
    });
    expect(messageFromForm(form({ locales: 'en', 'title:en': 'Update' })).problem).toBe('message.text');
    expect(messageFromForm(form({ locales: '' })).problem).toBe('message.locales');
  });

  it('defaults come from the platform’s update message in the rules', () => {
    const manifest = { platforms: { ios: { message: { en: { title: 'New **version**', body: 'Update now.' } } }, android: {} } };
    expect(manifestPlatforms(manifest)).toEqual(['android', 'ios']);
    expect(defaultMessage(manifest, 'ios')).toEqual({ en: { title: 'New version', body: 'Update now.' } });
    expect(defaultMessage(manifest, 'android')).toEqual({ en: { title: 'Update available', body: 'A new version is ready. Tap to update.' } });
    expect(manifestPlatforms(null)).toEqual([]);
  });

  it('routes offered: cloud only with the plan and a cloud provider', () => {
    expect(viaOptions(true, ['apns', 'webhook']).map((v) => v.value)).toEqual(['cloud', 'webhook']);
    expect(viaOptions(false, ['apns', 'onesignal']).map((v) => v.value)).toEqual(['onesignal']);
    expect(viaOptions(true, ['webhook']).map((v) => v.value)).toEqual(['webhook']);
  });

  it('counts and labels', () => {
    const c = countOf({ matched: 10, capped: 2, ready: 6, apns: 8, fcm: 0, expo: 2, identified: 4 });
    expect(countLine(c, 'cloud')).toBe('6 of 10 will get it (2 had a reminder in the last 7 days; 2 use a provider you have not set up).');
    expect(countLine({ ...c, ready: 8 }, 'webhook')).toBe('8 of 10 will get it (2 had a reminder in the last 7 days).');
    expect(countLine(countOf(null), 'cloud')).toBe('No installs match right now.');
    expect(audienceLabel({ platform: 'iOS', outcomes: ['recommended', 'required'] })).toBe('iOS · should or must update');
    expect(audienceLabel({ platform: 'Android', below: '2.4' })).toBe('Android · below 2.4');
  });

  it('overview and automatic settings', () => {
    expect(overviewOf({ cloudPush: true, providers: [{ provider: 'apns', summary: { keyId: 'K' }, updatedAt: 't' }, { provider: 'sms' }], settings: { newVersionDays: 3 } })).toEqual({
      cloudPush: true,
      providers: [{ provider: 'apns', summary: { keyId: 'K' }, updatedAt: 't' }],
      settings: { newVersionDays: 3, belowMinimumDays: null },
    });
    expect(autoSettingsFromForm(form({ newVersion: 'on', newVersionDays: '3', belowMinimumDays: '0' }))).toEqual({ newVersionDays: 3, belowMinimumDays: null, problem: null });
    expect(autoSettingsFromForm(form({ belowMinimum: 'on', belowMinimumDays: '0' }))).toMatchObject({ newVersionDays: null, belowMinimumDays: 0, problem: null });
    expect(autoSettingsFromForm(form({ newVersion: 'on', newVersionDays: '0' })).problem).toMatch(/Days/);
    expect(autoSettingsFromForm(form({ newVersion: 'on', newVersionDays: '61' })).problem).toMatch(/Days/);
  });
});
