/**
 * The React Native platform plugin. Every native capability is optional: it uses the Expo module
 * when the app has it and degrades when it does not, so it runs in Expo Go and bare apps alike.
 */
import { Linking, Platform } from 'react-native';
import {
  definePlugin,
  memoryStorage,
  type AppInfo,
  type Attachment,
  type KeyValueStorage,
  type Plugin,
} from '@iauti/platform';

declare const require: (name: string) => unknown;
declare const __DEV__: boolean | undefined;

/** Metro treats a require inside try/catch as optional: missing modules resolve to undefined. */
function optional<T>(load: () => unknown): T | undefined {
  try {
    return load() as T;
  } catch {
    return undefined;
  }
}

interface ExpoApplication {
  nativeApplicationVersion: string | null;
  nativeBuildVersion: string | null;
  applicationId: string | null;
}
interface ExpoConstants {
  default?: {
    expoConfig?: {
      version?: string;
      ios?: { version?: string; buildNumber?: string; bundleIdentifier?: string };
      android?: { version?: string; versionCode?: number; package?: string };
    };
  };
}
interface ExpoLocalization {
  getLocales(): { languageTag: string; regionCode: string | null }[];
}
interface ViewShot {
  captureScreen(options: { format: 'jpg'; quality: number; result: 'base64' }): Promise<string>;
}
interface ExpoSensors {
  Accelerometer: {
    setUpdateInterval(ms: number): void;
    addListener(cb: (m: { x: number; y: number; z: number }) => void): { remove(): void };
  };
}

export interface ReactNativePlatformOptions {
  /** Where IAUTI Platform keeps its state. Default: MMKV when installed, else memory (lost on restart). */
  storage?: KeyValueStorage;
  /** Override what the native modules report. */
  info?: Partial<Omit<AppInfo, 'app'>>;
  /** Default 2.6 g. */
  shakeThreshold?: number;
}

/** An MMKV instance as IAUTI Platform storage (react-native-mmkv 3 or 4). */
export function mmkvStorage(mmkv: {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  delete?(key: string): void;
  remove?(key: string): void;
}): KeyValueStorage {
  return {
    get: (key) => mmkv.getString(key) ?? null,
    set: (key, value) => mmkv.set(key, value),
    remove: (key) => void (mmkv.remove ? mmkv.remove(key) : mmkv.delete?.(key)),
  };
}

/** @react-native-async-storage/async-storage as IAUTI Platform storage. */
export function asyncStorage(storage: {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}): KeyValueStorage {
  return { get: (k) => storage.getItem(k), set: (k, v) => storage.setItem(k, v), remove: (k) => storage.removeItem(k) };
}

function defaultStorage(): KeyValueStorage {
  const mmkv = optional<{
    createMMKV?: (o: { id: string }) => Parameters<typeof mmkvStorage>[0];
    MMKV?: new (o: { id: string }) => Parameters<typeof mmkvStorage>[0];
  }>(() => require('react-native-mmkv'));
  try {
    if (mmkv?.createMMKV) return mmkvStorage(mmkv.createMMKV({ id: 'iauti-platform' }));
    if (mmkv?.MMKV) return mmkvStorage(new mmkv.MMKV({ id: 'iauti-platform' }));
  } catch {
    /* MMKV not linked in this binary (Expo Go): fall through */
  }
  if (typeof __DEV__ !== 'undefined' && __DEV__)
    console.warn('[platform] No storage passed and react-native-mmkv is unavailable: state is kept in memory only.');
  return memoryStorage();
}

function osVersion(): string | undefined {
  if (Platform.OS === 'android') {
    const release = (Platform.constants as { Release?: string } | undefined)?.Release;
    return release ?? String(Platform.Version);
  }
  return typeof Platform.Version === 'string' ? Platform.Version : String(Platform.Version);
}

function deviceInfo(): Omit<AppInfo, 'app'> {
  const application = optional<ExpoApplication>(() => require('expo-application'));
  const config = optional<ExpoConstants>(() => require('expo-constants'))?.default?.expoConfig;
  const locales = optional<ExpoLocalization>(() => require('expo-localization'))?.getLocales?.();
  const locale = locales?.[0]?.languageTag ?? Intl.DateTimeFormat().resolvedOptions().locale;
  const region = locales?.[0]?.regionCode ?? locale.split('-')[1];
  const ios = Platform.OS === 'ios';
  const buildText =
    application?.nativeBuildVersion ??
    (ios ? config?.ios?.buildNumber : config?.android?.versionCode?.toString()) ??
    undefined;
  const build = buildText !== undefined && /^\d+$/.test(buildText) ? Number(buildText) : undefined;
  const bundleId =
    application?.applicationId ?? (ios ? config?.ios?.bundleIdentifier : config?.android?.package) ?? undefined;
  const os = osVersion();
  return {
    platform: Platform.OS,
    version:
      application?.nativeApplicationVersion ??
      (ios ? config?.ios?.version : config?.android?.version) ??
      config?.version ??
      '0.0.0',
    ...(build !== undefined ? { build } : {}),
    ...(os ? { osVersion: os } : {}),
    locale,
    ...(region ? { region: region.toUpperCase() } : {}),
    ...(typeof __DEV__ !== 'undefined' && __DEV__ ? { installSource: 'dev' } : {}),
    ...(bundleId ? { bundleId } : {}),
  };
}

async function captureScreen(): Promise<Attachment | null> {
  const shot = optional<ViewShot>(() => require('react-native-view-shot'));
  if (!shot?.captureScreen) return null;
  const data = await shot.captureScreen({ format: 'jpg', quality: 0.7, result: 'base64' });
  return { filename: 'screen.jpg', contentType: 'image/jpeg', data, bytes: Math.floor((data.length * 3) / 4) };
}

function shakeListener(threshold: number) {
  return (listener: () => void) => {
    const sensors = optional<ExpoSensors>(() => require('expo-sensors'));
    if (!sensors?.Accelerometer) return () => {};
    let last = 0;
    sensors.Accelerometer.setUpdateInterval(100);
    const sub = sensors.Accelerometer.addListener(({ x, y, z }) => {
      const g = Math.sqrt(x * x + y * y + z * z);
      const now = Date.now();
      if (g > threshold && now - last > 1500) {
        last = now;
        listener();
      }
    });
    return () => sub.remove();
  };
}

/** Device info, storage, links, screenshots (react-native-view-shot) and shake (expo-sensors). */
export function reactNativePlatform(options: ReactNativePlatformOptions = {}): Plugin {
  const storage = options.storage ?? defaultStorage();
  return definePlugin({
    name: 'react-native',
    provides: {
      platform: {
        info: () => ({ ...deviceInfo(), ...options.info }),
        storage,
        openUrl: async (url) => void (await Linking.openURL(url)),
        captureScreen,
        onShake: shakeListener(options.shakeThreshold ?? 2.6),
      },
    },
  });
}

interface ExpoStoreReview {
  isAvailableAsync(): Promise<boolean>;
  requestReview(): Promise<void>;
}

/** The system review prompt via expo-store-review (StoreKit on iOS, Play In-App Review). */
export function storeReview(): Plugin {
  const module = optional<ExpoStoreReview>(() => require('expo-store-review'));
  return definePlugin({
    name: 'expo-store-review',
    provides: {
      reviewPresenter: {
        name: 'expo-store-review',
        isAvailable: async () => (module ? module.isAvailableAsync() : false),
        request: async () => module?.requestReview(),
      },
    },
  });
}

/**
 * Reports as an email the user sends from their mail app: no backend, nothing leaves the device
 * until they tap Send. Text only (mailto cannot attach files). "sent" means the composer opened.
 */
export function mailSink(options: { to: string; subject?: (kind: string) => string; name?: string }): Plugin {
  const name = options.name ?? 'mail';
  return definePlugin({
    name,
    provides: {
      feedbackSink: {
        name,
        acceptsAttachments: false,
        async submit(report) {
          const lines = [
            report.message,
            '',
            '—',
            `${report.app.id} ${report.app.version}${report.app.build !== undefined ? ` (${report.app.build})` : ''} · ${report.app.platform} ${report.app.osVersion ?? ''}`.trim(),
            ...Object.entries(report.context).map(([k, v]) => `${k}: ${v}`),
            `report: ${report.id}`,
          ];
          const subject = options.subject?.(report.kind) ?? `[${report.app.id}] ${report.kind}`;
          const url = `mailto:${options.to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join('\n'))}`;
          if (!(await Linking.canOpenURL(url))) throw new Error('No mail app');
          await Linking.openURL(url);
        },
      },
    },
  });
}
