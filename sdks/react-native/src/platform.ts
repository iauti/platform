/**
 * The React Native platform plugin. Every native capability is optional: it uses the Expo module
 * when the app has it and degrades when it does not, so it runs in Expo Go and bare apps alike.
 */
import { Linking, NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import {
  AttachmentFactory,
  definePlugin,
  memoryStorage,
  storeLinksFor,
  type AppInfo,
  type Attachment,
  type KeyValueStorage,
  type Plugin,
} from '@iauti/platform';

declare const require: (name: string) => unknown;
declare const __DEV__: boolean | undefined;

/*
 * Optional peers. Metro resolves every `require('…')` while bundling and fails the bundle when the
 * module is missing, unless the call sits directly in a `try` block (Metro's
 * `allowOptionalDependencies`, on in the Expo and React Native defaults): then a missing module
 * throws at run time and the catch skips the feature. So each require below is written inline in
 * its own try block, never through a helper, and apps need no resolver workaround. Apps can also
 * pass the modules in (`modules` option), which skips the lookup altogether.
 *
 * A module whose JavaScript is installed but whose native side is not linked (hoisted into a
 * monorepo, or pulled in by another package) throws while it loads. In a release build Metro
 * reports that as a fatal error before our catch runs, so the app would crash on start. Each
 * lookup therefore checks first that the native module is registered, and skips it if not.
 */
const expoModules = () => (globalThis as { expo?: { modules?: Record<string, unknown> } }).expo?.modules;
/** True when Expo Modules registered this native module (expo-modules-core installs `global.expo.modules`). */
function expoLinked(name: string): boolean {
  try {
    return expoModules()?.[name] != null;
  } catch {
    return false;
  }
}
/** True when a classic or TurboModule with this name is registered. */
function nativeLinked(name: string): boolean {
  try {
    return TurboModuleRegistry.get(name) != null || NativeModules[name] != null;
  } catch {
    return false;
  }
}
function loadApplication(): unknown {
  if (!expoLinked('ExpoApplication')) return undefined;
  try {
    return require('expo-application');
  } catch {
    return undefined;
  }
}
function loadConstants(): unknown {
  try {
    return require('expo-constants');
  } catch {
    return undefined;
  }
}
function loadLocalization(): unknown {
  if (!expoLinked('ExpoLocalization')) return undefined;
  try {
    return require('expo-localization');
  } catch {
    return undefined;
  }
}
function loadViewShot(): unknown {
  if (!nativeLinked('RNViewShot')) return undefined;
  try {
    return require('react-native-view-shot');
  } catch {
    return undefined;
  }
}
function loadSensors(): unknown {
  if (!expoLinked('ExponentAccelerometer')) return undefined;
  try {
    return require('expo-sensors');
  } catch {
    return undefined;
  }
}
function loadScreenCapture(): unknown {
  if (!expoLinked('ExpoScreenCapture')) return undefined;
  try {
    return require('expo-screen-capture');
  } catch {
    return undefined;
  }
}
function loadMmkv(): unknown {
  try {
    return require('react-native-mmkv');
  } catch {
    return undefined;
  }
}
/** The native module names @react-native-async-storage/async-storage registers (v1 / v2 / v3). */
const ASYNC_STORAGE_NATIVE = ['RNCAsyncStorage', 'RNC_AsyncSQLiteDBStorage', 'PlatformLocalStorage', 'RNAsyncStorage'];
function loadAsyncStorage(): unknown {
  if (!ASYNC_STORAGE_NATIVE.some(nativeLinked)) return undefined;
  try {
    return require('@react-native-async-storage/async-storage');
  } catch {
    return undefined;
  }
}
function loadStoreReview(): unknown {
  if (!expoLinked('ExpoStoreReview')) return undefined;
  try {
    return require('expo-store-review');
  } catch {
    return undefined;
  }
}

function loadInAppUpdates(): unknown {
  if (!expoLinked('ExpoInAppUpdates')) return undefined;
  try {
    return require('expo-in-app-updates');
  } catch {
    return undefined;
  }
}

/** An injected module wins; `null` turns the feature off; `undefined` looks the module up. */
function pick<T>(injected: T | null | undefined, load: () => unknown): T | undefined {
  if (injected === null) return undefined;
  return injected ?? ((load() ?? undefined) as T | undefined);
}

/** `require` gives the module namespace; with some interop settings the API sits on `default`. */
function unwrap<T>(module: unknown, field: string): T | undefined {
  if (!module || typeof module !== 'object') return undefined;
  const m = module as Record<string, unknown> & { default?: Record<string, unknown> };
  if (field in m) return m as T;
  if (m.default && typeof m.default === 'object' && field in m.default) return m.default as T;
  return m as T;
}

export interface ExpoApplicationModule {
  nativeApplicationVersion?: string | null;
  nativeBuildVersion?: string | null;
  applicationId?: string | null;
  /** iOS: APP_STORE (5) for TestFlight and App Store, DEVELOPMENT (3), AD_HOC (4), SIMULATOR (1)… */
  getIosApplicationReleaseTypeAsync?(): Promise<number>;
  /** iOS, expo-application 7+: StoreKit's environment; `sandbox` for TestFlight. */
  getAppleStoreEnvironmentAsync?(): Promise<string | null>;
  /** Android: the Play install referrer (`utm_source=google-play…` for Play installs). */
  getInstallReferrerAsync?(): Promise<string>;
}
export interface ExpoConstantsModule {
  expoConfig?: {
    version?: string;
    /** `appStoreUrl` (app.json `ios.appStoreUrl`) gives the App Store id for the Update fallback link. */
    ios?: { version?: string; buildNumber?: string; bundleIdentifier?: string; appStoreUrl?: string };
    android?: { version?: string; versionCode?: number; package?: string };
  } | null;
}
export interface ExpoLocalizationModule {
  getLocales(): { languageTag: string; regionCode: string | null }[];
}
export interface ViewShotModule {
  captureScreen(options: { format: 'jpg'; quality: number; result: 'base64' }): Promise<string>;
}
export interface ExpoSensorsModule {
  Accelerometer: {
    setUpdateInterval(ms: number): void;
    addListener(cb: (m: { x: number; y: number; z: number }) => void): { remove(): void };
  };
}

export interface ExpoScreenCaptureModule {
  /** iOS, and Android 14+ (DETECT_SCREEN_CAPTURE, added by the module's config plugin). */
  addScreenshotListener(listener: () => void): { remove(): void };
}

/**
 * The optional native modules, passed in rather than looked up:
 * `modules: { application: Application, constants: Constants }` after
 * `import * as Application from 'expo-application'` and `import Constants from 'expo-constants'`.
 * `null` turns one off. Leave a key out to use the module when the app has it installed.
 */
export interface ReactNativeModules {
  application?: ExpoApplicationModule | null;
  constants?: ExpoConstantsModule | { default: ExpoConstantsModule } | null;
  localization?: ExpoLocalizationModule | null;
  viewShot?: ViewShotModule | null;
  sensors?: ExpoSensorsModule | null;
  /** System screenshots for the `screenshot` feedback trigger (expo-screen-capture). */
  screenCapture?: ExpoScreenCaptureModule | null;
  /** react-native-mmkv (`import * as MMKV from 'react-native-mmkv'`), the default storage. */
  mmkv?: MmkvModule | null;
  /** @react-native-async-storage/async-storage, the storage when MMKV is not there (Expo Go). */
  asyncStorage?: AsyncStorageModule | { default: AsyncStorageModule } | null;
}

type MmkvInstance = Parameters<typeof mmkvStorage>[0];
export interface MmkvModule {
  /** react-native-mmkv 4. */
  createMMKV?: (o: { id: string }) => MmkvInstance;
  /** react-native-mmkv 3. */
  MMKV?: new (o: { id: string }) => MmkvInstance;
}
export interface AsyncStorageModule {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface ReactNativePlatformOptions {
  /**
   * Where IAUTI Platform keeps its state (cached manifest, install id, dismissals). Default:
   * react-native-mmkv when linked, else @react-native-async-storage/async-storage (Expo Go ships
   * it), else memory, which loses everything on restart (warned once, release builds too).
   */
  storage?: KeyValueStorage;
  /**
   * Override what the native modules report, e.g. `{ version: '1.4.2', build: 41 }` in an app
   * without expo-application and expo-constants. Wins over every lookup.
   */
  info?: Partial<Omit<AppInfo, 'app'>>;
  /** Pass optional native modules in instead of having them looked up (see `ReactNativeModules`). */
  modules?: ReactNativeModules;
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

let warnedMemory = false;

/** MMKV, else AsyncStorage, else memory (with one console.warn, in release builds too). */
function defaultStorage(modules: ReactNativeModules = {}): KeyValueStorage {
  const mmkv = unwrap<MmkvModule>(pick(modules.mmkv, loadMmkv), 'createMMKV');
  try {
    if (mmkv?.createMMKV) return mmkvStorage(mmkv.createMMKV({ id: 'iauti-platform' }));
    if (mmkv?.MMKV) return mmkvStorage(new mmkv.MMKV({ id: 'iauti-platform' }));
  } catch {
    /* MMKV not linked in this binary (Expo Go): fall through */
  }
  const async = unwrap<AsyncStorageModule>(pick(modules.asyncStorage, loadAsyncStorage), 'getItem');
  if (async && typeof async.getItem === 'function') return asyncStorage(async);
  if (!warnedMemory) {
    warnedMemory = true;
    // Not only in __DEV__: a release build without storage gets a new install id and no cached
    // manifest on every launch (rollout buckets move, monthly active installs count it again).
    console.warn(
      '[platform] No storage passed and neither react-native-mmkv nor @react-native-async-storage/async-storage is available: ' +
        'state is kept in memory only and lost on every launch. Install react-native-mmkv (or AsyncStorage in Expo Go).',
    );
  }
  return memoryStorage();
}

function osVersion(): string | undefined {
  if (Platform.OS === 'android') {
    const release = (Platform.constants as { Release?: string } | undefined)?.Release;
    return release ?? String(Platform.Version);
  }
  return typeof Platform.Version === 'string' ? Platform.Version : String(Platform.Version);
}

const text = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined;

/**
 * Version, build and bundle id: expo-application (the native values) when installed, else
 * expo-constants' `expoConfig` (app.json / app.config: `version`, `ios.buildNumber`,
 * `android.versionCode`). The `info` option overrides both.
 */
function deviceInfo(modules: ReactNativeModules = {}): Omit<AppInfo, 'app'> {
  const application = unwrap<ExpoApplicationModule>(
    pick(modules.application, loadApplication),
    'nativeApplicationVersion',
  );
  const config = unwrap<ExpoConstantsModule>(pick(modules.constants, loadConstants), 'expoConfig')?.expoConfig ?? undefined;
  const localization = unwrap<ExpoLocalizationModule>(pick(modules.localization, loadLocalization), 'getLocales');
  let locales: { languageTag: string; regionCode: string | null }[] | undefined;
  try {
    locales = localization?.getLocales?.();
  } catch {
    locales = undefined;
  }
  const locale = locales?.[0]?.languageTag ?? Intl.DateTimeFormat().resolvedOptions().locale;
  const region = locales?.[0]?.regionCode ?? locale.split('-')[1];
  const ios = Platform.OS === 'ios';
  const buildText =
    text(application?.nativeBuildVersion) ?? text(ios ? config?.ios?.buildNumber : config?.android?.versionCode);
  const build = buildText !== undefined && /^\d+$/.test(buildText) ? Number(buildText) : undefined;
  const bundleId = text(application?.applicationId) ?? text(ios ? config?.ios?.bundleIdentifier : config?.android?.package);
  const os = osVersion();
  const appStoreId = ios ? /\/id(\d+)/.exec(config?.ios?.appStoreUrl ?? '')?.[1] : undefined;
  return {
    platform: Platform.OS,
    version:
      text(application?.nativeApplicationVersion) ??
      text(ios ? config?.ios?.version : config?.android?.version) ??
      text(config?.version) ??
      '0.0.0',
    ...(build !== undefined ? { build } : {}),
    ...(os ? { osVersion: os } : {}),
    locale,
    ...(region ? { region: region.toUpperCase() } : {}),
    ...(bundleId ? { bundleId } : {}),
    ...(appStoreId ? { appStoreId } : {}),
  };
}

/** This app's own store links, best first (empty when the app info cannot address the page). */
export function deviceStoreLinks(modules?: ReactNativeModules): string[] {
  try {
    return storeLinksFor(deviceInfo(modules));
  } catch {
    return [];
  }
}

const INSTALL_SOURCE_TIMEOUT_MS = 1000;

/**
 * Maps an Android installer package (`PackageManager.getInstallSourceInfo().installingPackageName`,
 * e.g. react-native-device-info's `getInstallerPackageNameSync()`) to an install source.
 */
export function installSourceFromInstaller(installer: string | null | undefined): string {
  if (!installer) return 'sideload';
  if (installer === 'com.android.vending') return 'play';
  if (/^com\.(google\.)?android\.packageinstaller$/.test(installer)) return 'sideload';
  return 'unknown';
}

/**
 * Where this build came from (spec §2 `installSource`), with what expo-application offers:
 * - development builds (`__DEV__`) → `dev`
 * - iOS: the release type (simulator / development → `dev`, ad hoc / enterprise → `sideload`);
 *   an App Store–signed build is `testflight` when StoreKit's environment is `sandbox` (TestFlight
 *   and App Review), `appstore` when it is `production`, `unknown` when StoreKit cannot tell.
 * - Android: the Play install referrer → `play`; anything else stays unset (the referrer cannot
 *   tell a sideload from an install the Play Store does not know). Pass `info.installSource` with
 *   `installSourceFromInstaller(...)` for the exact answer.
 * Never takes longer than a second; unknown is left out.
 */
async function detectInstallSource(application: ExpoApplicationModule | undefined): Promise<string | undefined> {
  if (typeof __DEV__ !== 'undefined' && __DEV__) return 'dev';
  if (!application) return undefined;
  if (Platform.OS === 'ios') {
    const type = await application.getIosApplicationReleaseTypeAsync?.();
    if (type === 1 || type === 3) return 'dev'; // SIMULATOR, DEVELOPMENT
    if (type === 2 || type === 4) return 'sideload'; // ENTERPRISE, AD_HOC
    if (type !== 5) return undefined; // UNKNOWN
    if (!application.getAppleStoreEnvironmentAsync) return 'unknown';
    const env = await application.getAppleStoreEnvironmentAsync();
    return env === 'sandbox' ? 'testflight' : env === 'production' ? 'appstore' : env === 'xcode' ? 'dev' : 'unknown';
  }
  if (Platform.OS === 'android') {
    const referrer = await application.getInstallReferrerAsync?.();
    return referrer && /utm_source=google-play|gclid=/.test(referrer) ? 'play' : undefined;
  }
  return undefined;
}

function installSource(modules: ReactNativeModules): () => Promise<string | undefined> {
  let pending: Promise<string | undefined> | undefined;
  return () =>
    (pending ??= (async () => {
      const application = unwrap<ExpoApplicationModule>(pick(modules.application, loadApplication), 'nativeApplicationVersion');
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          detectInstallSource(application).catch(() => undefined),
          new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), INSTALL_SOURCE_TIMEOUT_MS))),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    })());
}

function screenCapture(modules: ReactNativeModules) {
  return async (): Promise<Attachment | null> => {
    const shot = unwrap<ViewShotModule>(pick(modules.viewShot, loadViewShot), 'captureScreen');
    if (!shot?.captureScreen) return null;
    const data = await shot.captureScreen({ format: 'jpg', quality: 0.7, result: 'base64' });
    return AttachmentFactory.screenshot(data);
  };
}

function shakeListener(threshold: number, modules: ReactNativeModules) {
  return (listener: () => void) => {
    const sensors = unwrap<ExpoSensorsModule>(pick(modules.sensors, loadSensors), 'Accelerometer');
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

function screenshotListener(modules: ReactNativeModules) {
  return (listener: () => void) => {
    const module = unwrap<ExpoScreenCaptureModule>(pick(modules.screenCapture, loadScreenCapture), 'addScreenshotListener');
    if (!module?.addScreenshotListener) return () => {};
    try {
      const sub = module.addScreenshotListener(listener);
      return () => sub.remove();
    } catch {
      return () => {};
    }
  };
}

/**
 * Device info, storage, links, screen captures (react-native-view-shot), shake (expo-sensors) and
 * system screenshots (expo-screen-capture, for the `screenshot` feedback trigger).
 */
export function reactNativePlatform(options: ReactNativePlatformOptions = {}): Plugin {
  const modules = options.modules ?? {};
  const storage = options.storage ?? defaultStorage(modules);
  const source = installSource(modules);
  return definePlugin({
    name: 'react-native',
    provides: {
      platform: {
        info: async () => {
          const base = deviceInfo(modules);
          const detected = options.info?.installSource ? undefined : await source();
          return { ...base, ...(detected ? { installSource: detected } : {}), ...options.info };
        },
        storage,
        openUrl: async (url) => void (await Linking.openURL(url)),
        captureScreen: screenCapture(modules),
        onShake: shakeListener(options.shakeThreshold ?? 2.6, modules),
        onScreenshot: screenshotListener(modules),
      },
    },
  });
}

export interface ExpoStoreReviewModule {
  isAvailableAsync(): Promise<boolean>;
  requestReview(): Promise<void>;
}

/**
 * The system review prompt via expo-store-review (StoreKit on iOS, Play In-App Review). Pass the
 * module (`storeReview(StoreReview)` after `import * as StoreReview from 'expo-store-review'`) or
 * leave it out to use it when installed.
 */
export function storeReview(injected?: ExpoStoreReviewModule | null): Plugin {
  const module = unwrap<ExpoStoreReviewModule>(pick(injected, loadStoreReview), 'requestReview');
  return definePlugin({
    name: 'expo-store-review',
    provides: {
      reviewPresenter: {
        name: 'expo-store-review',
        isAvailable: async () => (module?.isAvailableAsync ? module.isAvailableAsync() : false),
        request: async () => module?.requestReview?.(),
      },
    },
  });
}

export interface ExpoInAppUpdatesModule {
  checkForUpdate(): Promise<{ updateAvailable: boolean }>;
}

/**
 * Android: asks Google Play (In-App Updates, via expo-in-app-updates) whether it has an update for
 * this device and account, so nobody is sent to a version still in review or not rolled out to them.
 * It only asks: it never starts Play's own update flow. Play gives no version name, so with nothing
 * newer the store's version is the installed one, and with an update the manifest decides alone.
 *
 * Does nothing on other platforms. Add it after `itunesLookup()`: the last store source wins. Pass
 * the module or leave it out to use it when installed.
 */
export function playUpdates(injected?: ExpoInAppUpdatesModule | null): Plugin {
  const name = 'play-updates';
  if (Platform.OS !== 'android') return definePlugin({ name });
  const module = unwrap<ExpoInAppUpdatesModule>(pick(injected, loadInAppUpdates), 'checkForUpdate');
  return definePlugin({
    name,
    provides: {
      storeVersion: {
        name,
        async latestVersion(info) {
          const play = await module?.checkForUpdate();
          return play?.updateAvailable === false ? info.version : null;
        },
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
            `${report.app.id} ${report.app.version}${report.app.build !== undefined ? ` (${report.app.build})` : ''} · ${report.app.platform} ${report.app.osVersion ?? ''}`.trim() +
              (report.app.installSource ? ` · ${report.app.installSource}` : ''),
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
