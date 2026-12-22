/** The runtime: resolves plugins into ports, starts modules, keeps fail-open promises. */
import type { EvalContext } from './evaluate';
import { sha256Hex } from './hash';
import { parseManifest, type Facts, type Manifest } from './manifest';
import {
  PLUGIN_API_VERSION,
  type AppInfo,
  type FeedbackSink,
  type Hooks,
  type KeyValueStorage,
  type Plugin,
  type PortName,
  type SinglePorts,
} from './plugin';
import { createStore, type Store, type WritableStore } from './store';

export class AppOpsSetupError extends Error {
  override name = 'AppOpsSetupError';
}

export interface Timeouts {
  /** Budget for the ConfigSource on start. Default 1500 ms. */
  config: number;
  /** Budget for each plugin's facts. Default 300 ms. */
  facts: number;
  /** Budget for a store version lookup. Default 3000 ms. */
  storeVersion: number;
}

export interface AppOpsOptions {
  /** Your app id: the manifest's `app`, also the storage namespace. */
  app: string;
  timeouts?: Partial<Timeouts>;
  /** Called for every error a plugin or module swallows. Default: console.warn in development. */
  onError?: (e: { plugin?: string; where: string; error: unknown }) => void;
  /** For tests. */
  now?: () => number;
}

export interface Runtime {
  readonly app: string;
  readonly timeouts: Timeouts;
  readonly manifest$: Store<Manifest | null>;
  readonly facts$: Store<Facts>;
  readonly started$: Store<boolean>;
  info(): AppInfo;
  context(): EvalContext;
  port<K extends keyof SinglePorts>(name: K): SinglePorts[K] | undefined;
  sinks(): FeedbackSink[];
  storage: {
    get<T>(key: string): Promise<T | null>;
    set(key: string, value: unknown): Promise<void>;
    remove(key: string): Promise<void>;
  };
  emit<K extends keyof Hooks>(hook: K, arg: Parameters<Hooks[K]>[0]): void;
  reportContext(): Promise<Record<string, string>>;
  randomId(): string;
  now(): number;
  module<T>(key: string): T | undefined;
  error(where: string, error: unknown, plugin?: string): void;
  /** Resolve `promise` or give `fallback` after `ms`; never rejects. */
  within<T>(ms: number, promise: Promise<T> | T, fallback: T, where: string, plugin?: string): Promise<T>;
}

export interface Module<K extends string, A> {
  key: K;
  /** Ports this module cannot work without: `start()` throws AppOpsSetupError when one is missing. */
  requires?: PortName[];
  create(runtime: Runtime): A;
  /** After facts and the cached manifest are in, before the remote config arrives. */
  start?(api: A, runtime: Runtime): Promise<void> | void;
}

export interface StartResult {
  source: 'remote' | 'cache' | 'none';
  manifest: Manifest | null;
}

type Listener<K extends keyof Hooks> = Hooks[K];

export interface AppOpsBase {
  readonly runtime: Runtime;
  /** Add a plugin. Order matters for single ports: the last one wins. */
  use(plugin: Plugin): this;
  /** Start: never rejects for network or plugin errors, only for setup errors (missing ports). */
  start(): Promise<StartResult>;
  /** Re-read the manifest from the ConfigSource (pull to refresh, app foreground). */
  refresh(): Promise<StartResult>;
  /** Facts the app itself knows (`plan`, `documents`). Merged over plugin facts. */
  setFacts(facts: Facts): void;
  on<K extends keyof Hooks>(hook: K, listener: Listener<K>): () => void;
}

export type AppOps<M> = AppOpsBase & M & {
  with<K extends string, A>(module: Module<K, A>): AppOps<M & { [P in K]: A }>;
};

const DEFAULT_TIMEOUTS: Timeouts = { config: 1500, facts: 300, storeVersion: 3000 };

function fallbackId(): string {
  const bytes = new Uint8Array(16);
  const c = (globalThis as { crypto?: { getRandomValues?(a: Uint8Array): Uint8Array } }).crypto;
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Create the client. Add plugins with `use()`, features with `with()`, then `start()`.
 *
 * ```ts
 * const ops = createAppOps({ app: 'suitcase' })
 *   .use(reactNativePlatform())
 *   .use(staticConfig({ url: 'https://example.com/appops/suitcase.json' }))
 *   .with(updates()).with(feedback())
 * await ops.start()
 * ```
 */
export function createAppOps(options: AppOpsOptions): AppOps<object> {
  const timeouts = { ...DEFAULT_TIMEOUTS, ...options.timeouts };
  const now = options.now ?? (() => Date.now());
  const plugins: Plugin[] = [];
  const listeners = new Map<keyof Hooks, Set<(arg: never) => void>>();
  const modules: { module: Module<string, unknown>; api: unknown }[] = [];
  const manifest$ = createStore<Manifest | null>(null);
  const facts$ = createStore<Facts>({});
  const started$ = createStore(false);
  let appFacts: Facts = {};
  let pluginFacts: Facts = {};
  let info: AppInfo | null = null;
  let installId: string | undefined;
  let installHash: string | undefined;
  let starting: Promise<StartResult> | null = null;

  const error = (where: string, err: unknown, plugin?: string) => {
    try {
      if (options.onError) options.onError({ where, error: err, ...(plugin ? { plugin } : {}) });
      else if ((globalThis as { __DEV__?: boolean }).__DEV__)
        console.warn(`[appops] ${plugin ? `${plugin}: ` : ''}${where}`, err);
    } catch {
      /* an error reporter must not throw */
    }
    for (const p of plugins) {
      if (!p.hooks?.onError) continue;
      try {
        p.hooks.onError({ where, error: err, ...(plugin ? { plugin } : {}) });
      } catch {
        /* ignore */
      }
    }
  };

  const within = async <T,>(
    ms: number,
    promise: Promise<T> | T,
    fallback: T,
    where: string,
    plugin?: string,
  ): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve(promise),
        new Promise<T>((resolve) => {
          timer = setTimeout(() => {
            error(where, new Error(`timed out after ${ms} ms`), plugin);
            resolve(fallback);
          }, ms);
        }),
      ]);
    } catch (err) {
      error(where, err, plugin);
      return fallback;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const port = <K extends keyof SinglePorts>(name: K): SinglePorts[K] | undefined => {
    for (let i = plugins.length - 1; i >= 0; i--) {
      const provided = plugins[i]?.provides?.[name];
      if (provided) return provided as SinglePorts[K];
    }
    return undefined;
  };
  const sinks = (): FeedbackSink[] =>
    plugins.flatMap((p) => {
      const s = p.provides?.feedbackSink;
      return s ? (Array.isArray(s) ? s : [s]) : [];
    });

  const kv = (): KeyValueStorage => {
    const storage = port('platform')?.storage;
    if (!storage) throw new AppOpsSetupError('No platform plugin: add one with use() before start().');
    return storage;
  };
  const prefix = `appops:${options.app}:`;
  const storage: Runtime['storage'] = {
    async get<T>(key: string) {
      try {
        const raw = await kv().get(prefix + key);
        return raw == null ? null : (JSON.parse(raw) as T);
      } catch (err) {
        error(`storage.get ${key}`, err);
        return null;
      }
    },
    async set(key, value) {
      try {
        await kv().set(prefix + key, JSON.stringify(value));
      } catch (err) {
        error(`storage.set ${key}`, err);
      }
    },
    async remove(key) {
      try {
        await kv().remove(prefix + key);
      } catch (err) {
        error(`storage.remove ${key}`, err);
      }
    },
  };

  const emit: Runtime['emit'] = (hook, arg) => {
    for (const p of plugins) {
      const fn = p.hooks?.[hook] as ((a: typeof arg) => void) | undefined;
      if (!fn) continue;
      try {
        fn(arg);
      } catch (err) {
        error(`hook ${hook}`, err, p.name);
      }
    }
    for (const fn of listeners.get(hook) ?? []) {
      try {
        (fn as (a: typeof arg) => void)(arg);
      } catch (err) {
        error(`listener ${hook}`, err);
      }
    }
  };

  const runtime: Runtime = {
    app: options.app,
    timeouts,
    manifest$,
    facts$,
    started$,
    info() {
      if (!info) throw new AppOpsSetupError('AppOps is not started yet.');
      return info;
    },
    context() {
      const i = runtime.info();
      return {
        platform: i.platform,
        version: i.version,
        ...(i.build !== undefined ? { build: i.build } : {}),
        ...(i.osVersion ? { osVersion: i.osVersion } : {}),
        ...(i.region ? { region: i.region } : {}),
        ...(i.locale ? { locale: i.locale } : {}),
        ...(i.installSource ? { installSource: i.installSource } : {}),
        ...(installId ? { installId } : {}),
        ...(installHash ? { installHash } : {}),
        now: now(),
      };
    },
    port,
    sinks,
    storage,
    emit,
    async reportContext() {
      const parts = await Promise.all(
        plugins
          .filter((p) => p.context)
          .map((p) => within(timeouts.facts, (async () => (await p.context?.()) ?? {})(), {}, 'context', p.name)),
      );
      return Object.assign({}, ...parts);
    },
    randomId: () => port('platform')?.randomId?.() ?? fallbackId(),
    now,
    module: <T,>(key: string) => modules.find((m) => m.module.key === key)?.api as T | undefined,
    error,
    within,
  };

  const collectFacts = async () => {
    const parts = await Promise.all(
      plugins
        .filter((p) => p.facts)
        .map((p) => within<Facts>(timeouts.facts, (async () => (await p.facts?.()) ?? {})(), {}, 'facts', p.name)),
    );
    pluginFacts = Object.assign({}, ...parts);
    facts$.set({ ...pluginFacts, ...appFacts });
  };

  const fetchRemote = async (): Promise<StartResult> => {
    const source = port('configSource');
    if (!source || !info) return { source: manifest$.get() ? 'cache' : 'none', manifest: manifest$.get() };
    const loaded = info;
    const raw = await within<unknown>(timeouts.config, (async () => source.load(loaded))(), undefined, 'config', source.name);
    const manifest = raw === undefined ? null : parseManifest(raw);
    if (raw !== undefined && raw !== null && !manifest)
      error('config', new Error('Not an AppOps v1 manifest; keeping the cached one.'), source.name);
    if (manifest) {
      manifest$.set(manifest);
      await storage.set('manifest', manifest);
      emit('onConfig', { manifest, source: 'remote' });
      return { source: 'remote', manifest };
    }
    const cached = manifest$.get();
    emit('onConfig', { manifest: cached, source: cached ? 'cache' : 'none' });
    return { source: cached ? 'cache' : 'none', manifest: cached };
  };

  const doStart = async (): Promise<StartResult> => {
    const platform = port('platform');
    if (!platform) throw new AppOpsSetupError('No platform plugin: add reactNativePlatform() or memoryPlatform().');
    for (const { module } of modules)
      for (const name of module.requires ?? [])
        if (name === 'feedbackSinks' ? sinks().length === 0 : !port(name))
          throw new AppOpsSetupError(`Module "${module.key}" needs a ${name} plugin.`);

    const base = await within(timeouts.config, (async () => platform.info())(), null, 'platform.info');
    info = { platform: 'unknown', version: '0.0.0', ...(base ?? {}), app: options.app };
    installId = (await storage.get<string>('installId')) ?? undefined;
    if (!installId) {
      installId = runtime.randomId();
      await storage.set('installId', installId);
    }
    installHash = sha256Hex(installId);
    const session = (await storage.get<{ sessions: number; firstSeenAt: number }>('session')) ?? {
      sessions: 0,
      firstSeenAt: now(),
    };
    await storage.set('session', { ...session, sessions: session.sessions + 1 });
    emit('onStart', { info });

    const cached = parseManifest(await storage.get<unknown>('manifest'));
    if (cached) manifest$.set(cached);
    await collectFacts();
    for (const { module, api } of modules) {
      try {
        await module.start?.(api, runtime);
      } catch (err) {
        error(`module ${module.key} start`, err);
      }
    }
    started$.set(true);
    return fetchRemote();
  };

  const self = {
    runtime,
    use(plugin: Plugin) {
      if (plugin.apiVersion > PLUGIN_API_VERSION) {
        error(
          'use',
          new AppOpsSetupError(
            `Plugin "${plugin.name}" needs plugin API ${plugin.apiVersion}; this SDK has ${PLUGIN_API_VERSION}. It was not added.`,
          ),
          plugin.name,
        );
        return self;
      }
      plugins.push(plugin);
      return self;
    },
    with(module: Module<string, unknown>) {
      if (modules.some((m) => m.module.key === module.key))
        throw new AppOpsSetupError(`Module "${module.key}" was added twice.`);
      const api = module.create(runtime);
      modules.push({ module, api });
      (self as Record<string, unknown>)[module.key] = api;
      return self;
    },
    start() {
      starting ??= doStart().catch((err: unknown) => {
        starting = null;
        throw err;
      });
      return starting;
    },
    async refresh() {
      if (!info) return self.start();
      await collectFacts();
      return fetchRemote();
    },
    setFacts(facts: Facts) {
      appFacts = { ...appFacts, ...facts };
      facts$.set({ ...pluginFacts, ...appFacts });
    },
    on<K extends keyof Hooks>(hook: K, listener: Listener<K>) {
      const set = listeners.get(hook) ?? new Set();
      set.add(listener as (arg: never) => void);
      listeners.set(hook, set);
      return () => set.delete(listener as (arg: never) => void);
    },
  };
  return self as unknown as AppOps<object>;
}

/** Derived store helper for modules. */
export function derived<T>(
  sources: Store<unknown>[],
  compute: () => T,
  equal: (a: T, b: T) => boolean = (a, b) => JSON.stringify(a) === JSON.stringify(b),
): WritableStore<T> & { recompute(): void } {
  const store = createStore(compute());
  const recompute = () => {
    const next = compute();
    if (!equal(store.get(), next)) store.set(next);
  };
  for (const s of sources) s.subscribe(recompute);
  return Object.assign(store, { recompute });
}
