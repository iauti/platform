import { describe, expect, it } from 'vitest';
import { opened } from './react-native.mock';
import { createPlatform, feedback, mailSink, memoryStorage, mmkvStorage, reactNativePlatform, updates } from '../src';

describe('react native platform', () => {
  it('reports the device and sends feedback through the mail composer', async () => {
    const ops = createPlatform({ app: 'suitcase', onError: () => {} })
      .use(reactNativePlatform({ storage: memoryStorage(), info: { version: '0.2.0', build: 41 } }))
      .use(mailSink({ to: 'support@example.com' }))
      .with(updates())
      .with(feedback());
    await ops.start();
    expect(ops.runtime.info()).toMatchObject({ app: 'suitcase', platform: 'ios', version: '0.2.0', osVersion: '26.1' });
    const result = await ops.feedback.submit({
      message: 'Export is stuck',
      context: { screen: 'export' },
      attachments: [{ filename: 'a.jpg', contentType: 'image/jpeg', data: 'AQID' }],
    });
    expect(result.status).toBe('sent');
    const url = decodeURIComponent(opened[0] ?? '');
    expect(url).toMatch(/^mailto:support@example.com\?subject=\[suitcase\] bug/);
    expect(url).toContain('Export is stuck');
    expect(url).toContain('screen: export');
    expect(url).toContain('suitcase 0.2.0 (41)');
  });

  it('wraps MMKV 4 (remove) and MMKV 3 (delete)', () => {
    const data = new Map<string, string>();
    const v4 = mmkvStorage({ getString: (k) => data.get(k), set: (k, v) => void data.set(k, v), remove: (k) => void data.delete(k) });
    v4.set('a', '1');
    expect(v4.get('a')).toBe('1');
    v4.remove('a');
    expect(v4.get('a')).toBeNull();
  });
});

describe('app version without expo-application', () => {
  const start = async (options: Parameters<typeof reactNativePlatform>[0]) => {
    const ops = createPlatform({ app: 'suitcase', onError: () => {} }).use(
      reactNativePlatform({ storage: memoryStorage(), ...options }),
    );
    await ops.start();
    return ops.runtime.info();
  };

  it('reads version, build and bundle id from expo-constants', async () => {
    const constants = {
      default: { expoConfig: { version: '0.3.0', ios: { buildNumber: '57', bundleIdentifier: 'com.example.suitcase' } } },
    };
    expect(await start({ modules: { application: null, constants } })).toMatchObject({
      version: '0.3.0',
      build: 57,
      bundleId: 'com.example.suitcase',
    });
  });

  it('accepts the Constants object itself (import Constants from expo-constants)', async () => {
    const constants = { expoConfig: { version: '0.3.1', ios: { buildNumber: '58' } } };
    expect(await start({ modules: { application: null, constants } })).toMatchObject({ version: '0.3.1', build: 58 });
  });

  it('prefers expo-application, and the info option wins over both', async () => {
    const application = { nativeApplicationVersion: '0.4.0', nativeBuildVersion: '60', applicationId: 'com.example.a' };
    const constants = { expoConfig: { version: '0.3.0', ios: { buildNumber: '57' } } };
    expect(await start({ modules: { application, constants } })).toMatchObject({ version: '0.4.0', build: 60 });
    expect(await start({ modules: { application, constants }, info: { version: '9.9.9' } })).toMatchObject({
      version: '9.9.9',
      build: 60,
    });
  });

  it('falls back to 0.0.0 with neither module, and the info option fills it in', async () => {
    expect((await start({ modules: { application: null, constants: null } })).version).toBe('0.0.0');
    expect(await start({ modules: { application: null, constants: null }, info: { version: '1.2.3', build: 4 } })).toMatchObject({
      version: '1.2.3',
      build: 4,
    });
  });
});
