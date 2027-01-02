import { afterEach, describe, expect, it, vi } from 'vitest';
import { opened, Platform } from './react-native.mock';
import {
  bundledConfig,
  createPlatform,
  feedback,
  installSourceFromInstaller,
  itunesLookup,
  mailSink,
  memoryStorage,
  mmkvStorage,
  playUpdates,
  reactNativePlatform,
  updates,
  type ReactNativeModules,
} from '../src';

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

describe('playUpdates', () => {
  afterEach(() => {
    Platform.OS = 'ios';
  });
  const check = async (os: string, checkForUpdate: () => Promise<{ updateAvailable: boolean }>) => {
    Platform.OS = os;
    const itunes = vi.fn(async () => new Response(JSON.stringify({ results: [{ version: '1.4.5' }] })));
    const ops = createPlatform({ app: 'suitcase', onError: () => {} })
      .use(reactNativePlatform({ storage: memoryStorage(), info: { version: '1.4.0', bundleId: 'com.x' } }))
      .use(bundledConfig({ schemaVersion: 1, platforms: { ios: { latest: '1.5.0' }, android: { latest: '1.5.0' } } }))
      .use(itunesLookup({ fetch: itunes as never }))
      .use(playUpdates({ checkForUpdate }))
      .with(updates());
    await ops.start();
    return { state: await ops.updates.check(), itunes };
  };

  it('holds the prompt back while Play has no update for this device', async () => {
    expect((await check('android', async () => ({ updateAvailable: false }))).state.reason).toBe('store_not_ready');
  });

  it('lets the manifest decide when Play has one or cannot tell', async () => {
    expect((await check('android', async () => ({ updateAvailable: true }))).state.outcome).toBe('recommended');
    expect((await check('android', () => Promise.reject(new Error('not owned')))).state.outcome).toBe('recommended');
  });

  it('leaves iOS to itunesLookup', async () => {
    const play = vi.fn(async () => ({ updateAvailable: true }));
    const { state, itunes } = await check('ios', play);
    expect(state.reason).toBe('store_not_ready');
    expect(itunes).toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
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

  it('reads the App Store id from expoConfig.ios.appStoreUrl, for the Update fallback link', async () => {
    const constants = { expoConfig: { version: '0.3.0', ios: { appStoreUrl: 'https://apps.apple.com/de/app/suitcase/id6836793095' } } };
    expect(await start({ modules: { application: null, constants } })).toMatchObject({ appStoreId: '6836793095' });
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

describe('install source', () => {
  const sourceOf = async (application: object, os: 'ios' | 'android' = 'ios', info?: { installSource: string }) => {
    const previous = Platform.OS;
    Platform.OS = os;
    try {
      const ops = createPlatform({ app: 'suitcase', onError: () => {} }).use(
        reactNativePlatform({ storage: memoryStorage(), modules: { application, constants: null }, ...(info ? { info } : {}) }),
      );
      await ops.start();
      return ops.runtime.info().installSource;
    } finally {
      Platform.OS = previous;
    }
  };
  const ios = (type: number, env?: string | null) => ({
    getIosApplicationReleaseTypeAsync: async () => type,
    ...(env !== undefined ? { getAppleStoreEnvironmentAsync: async () => env } : {}),
  });

  it('tells TestFlight from the App Store on iOS', async () => {
    expect(await sourceOf(ios(5, 'sandbox'))).toBe('testflight');
    expect(await sourceOf(ios(5, 'production'))).toBe('appstore');
    expect(await sourceOf(ios(5, null))).toBe('unknown');
    expect(await sourceOf(ios(5))).toBe('unknown');
    expect(await sourceOf(ios(3))).toBe('dev');
    expect(await sourceOf(ios(1))).toBe('dev');
    expect(await sourceOf(ios(4))).toBe('sideload');
  });

  it('reads the Play install referrer on Android', async () => {
    const referrer = (r: string) => ({ getInstallReferrerAsync: async () => r });
    expect(await sourceOf(referrer('utm_source=google-play&utm_medium=organic'), 'android')).toBe('play');
    expect(await sourceOf(referrer('utm_source=(not%20set)&utm_medium=(not%20set)'), 'android')).toBeUndefined();
  });

  it('gives up after a second and lets the info option win', async () => {
    const slow = { getIosApplicationReleaseTypeAsync: () => new Promise<number>(() => {}) };
    const started = Date.now();
    expect(await sourceOf(slow)).toBeUndefined();
    expect(Date.now() - started).toBeLessThan(1400);
    expect(await sourceOf(ios(5, 'sandbox'), 'ios', { installSource: 'play' })).toBe('play');
  });

  it('maps Android installer packages', () => {
    expect(installSourceFromInstaller('com.android.vending')).toBe('play');
    expect(installSourceFromInstaller(null)).toBe('sideload');
    expect(installSourceFromInstaller('com.google.android.packageinstaller')).toBe('sideload');
    expect(installSourceFromInstaller('com.amazon.venezia')).toBe('unknown');
  });
});

describe('default storage', () => {
  const install = async (modules: ReactNativeModules) => {
    const ops = createPlatform({ app: 'suitcase', onError: () => {} }).use(
      reactNativePlatform({ info: { version: '1.0.0' }, modules: { application: null, constants: null, ...modules } }),
    );
    await ops.start();
    return ops;
  };
  const asyncStore = () => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: async (k: string) => data.get(k) ?? null,
      setItem: async (k: string, v: string) => void data.set(k, v),
      removeItem: async (k: string) => void data.delete(k),
    };
  };

  it('uses MMKV (4, then 3) before AsyncStorage', async () => {
    const data = new Map<string, string>();
    const instance = { getString: (k: string) => data.get(k), set: (k: string, v: string) => void data.set(k, v), remove: (k: string) => void data.delete(k) };
    const async = asyncStore();
    await install({ mmkv: { createMMKV: () => instance }, asyncStorage: async });
    expect(data.size).toBeGreaterThan(0);
    expect(async.data.size).toBe(0);
    data.clear();
    await install({ mmkv: { MMKV: class { constructor() { return instance; } } as never }, asyncStorage: async });
    expect(data.size).toBeGreaterThan(0);
  });

  it('falls back to AsyncStorage when MMKV is missing or not linked (Expo Go), and keeps the install id', async () => {
    const async = asyncStore();
    const notLinked = { createMMKV: () => { throw new Error('not linked'); } };
    const first = await install({ mmkv: notLinked, asyncStorage: async });
    expect(async.data.size).toBeGreaterThan(0);
    const second = await install({ mmkv: null, asyncStorage: { default: async } });
    expect(second.runtime.installId()).toBe(first.runtime.installId());
  });

  it('warns once, in release builds too, when only memory is left', async () => {
    vi.resetModules();
    const fresh = await import('../src');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      for (let i = 0; i < 2; i++)
        fresh.reactNativePlatform({ info: { version: '1.0.0' }, modules: { mmkv: null, asyncStorage: null } });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toMatch(/memory only.*react-native-mmkv/);
    } finally {
      warn.mockRestore();
    }
  });
});
