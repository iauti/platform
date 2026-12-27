/** The runtime: resolves plugins into ports, starts modules, keeps fail-open promises. */
import { EvalContextFactory, evaluateUpdate, type EvalContext, type UpdateResult } from './evaluate';
import { sha256Hex } from './hash';
import { parseManifest, type Facts, type Manifest } from './manifest';
import {
  PLUGIN_API_VERSION,
  type AppInfo,
  type FeedbackSink,
  type Hooks,
  type Identity,
  type KeyValueStorage,
  type PresenceSnapshot,
  type Plugin,
  type PortName,
  type SinglePorts,
} from './plugin';
import { checkInDue, presenceKey, presenceSnapshot } from './presence';
import { createStore, type Store, type WritableStore } from './store';

export class PlatformSetupError extends Error {
  override name = 'PlatformSetupError';
}

export interface Timeouts {
  /** Budget for the ConfigSource on start. Default 1500 ms. */
  config: number;
  /** Budget for each plugin's facts. Default 300 ms. */
  facts: number;
  /** Budget for a store version lookup. Default 3000 ms. */
  storeVersion: number;
}

export interface PlatformOptions {
  /** Your app id: the manifest's `app`, also the storage namespace. */
  app: string;
  timeouts?: Partial<Timeouts>;
  /** Called for every error a plugin or module swallows. Default: console.warn in development. */
  onError?: (e: { plugin?: string; where: string; error: unknown }) => void;
  /** Check in at least this often while the app runs, even when nothing changed. Default 12 h. */
  presenceIntervalMs?: number;
  /** For tests. */
  now?: () => number;
}

export interface Runtime {
  readonly app: string;
  readonly timeouts: Timeouts;
  readonly manifest$: Store<Manifest | null>;
  readonly facts$: Store<Facts>;
  readonly started$: Store<boolean>;
  /** This launch's first manifest load finished (any result). */
  readonly configSettled$: Store<boolean>;
  info(): AppInfo;
  /** The random install id (after start). Check-ins send it; sinks get it as `SinkMeta`. */
  installId(): string | undefined;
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
  /** Ports this module cannot work without: `start()` throws PlatformSetupError when one is missing. */
  requires?: PortName[];
  create(runtime: Runtime): A;
  /** After facts and the cached manifest are in, before the remote config arrives. */
  start?(api: A, runtime: Runtime): Promise<void> | void;
}

export interface StartResult {
  source: 'remote' | 'cache' | 'none';
  manifest: Manifest | null;
}

/** Builds what `start()` and `refresh()` resolve to (and the `onConfig` hook receives). */
export class StartResultFactory {
  /** A manifest fresh from the ConfigSource. */
  static remote(manifest: Manifest): StartResult {
    return { source: 'remote', manifest };
  }

  /** No fresh manifest: the cached one when there is one, else none. */
  static local(cached: Manifest | null): StartResult {
    return { source: cached ? 'cache' : 'none', manifest: cached };
  }
}

/** Launch count and first launch, kept on the device under `session`. */
export interface SessionRecord {
  sessions: number;
  /** Epoch milliseconds. */
  firstSeenAt: number;
}

export class SessionRecordFactory {
  /** Nothing recorded yet: no launch counted, first seen now. */
  static unseen(now: number): SessionRecord {
    return { sessions: 0, firstSeenAt: now };
  }

  /** The current launch is the first one. */
  static first(now: number): SessionRecord {
    return SessionRecordFactory.next(SessionRecordFactory.unseen(now));
  }

  /** One more launch. */
  static next(session: SessionRecord): SessionRecord {
    return { ...session, sessions: session.sessions + 1 };
  }
}

type Listener<K extends keyof Hooks> = Hooks[K];

export interface PlatformBase {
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
  /**
   * Tell the presence sink who this install is (after sign-in, when a push token arrives).
   * `traits` merge with earlier ones; everything else replaces. Kept on the device and sent
   * with every check-in. Without a presence plugin it is only stored.
   */
  identify(identity: Identity): Promise<void>;
  /** Forget the identity (sign-out). The install stays counted, anonymously. */
  resetIdentity(): Promise<void>;
  /** Send a check-in now unless an identical one was sent within the interval. */
  checkIn(options?: { force?: boolean }): Promise<boolean>;
}

export type Platform<M> = PlatformBase & M & {
  with<K extends string, A>(module: Module<K, A>): Platform<M & { [P in K]: A }>;
};

const DEFAULT_TIMEOUTS: Timeouts = { config: 1500, facts: 300, storeVersion: 3000 };
const PRESENCE_INTERVAL_MS = 12 * 60 * 60 * 1000;
const PRESENCE_TIMEOUT_MS = 10_000;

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
 * const ops = createPlatform({ app: 'suitcase' })
 *   .use(reactNativePlatform())
 *   .use(staticConfig({ url: 'https://example.com/platform/suitcase.json' }))
 *   .with(updates()).with(feedback())
 * await ops.start()
 * ```
 */
export function createPlatform(options: PlatformOptions): Platform<object> {
  const timeouts = { ...DEFAULT_TIMEOUTS, ...options.timeouts };
  const now = options.now ?? (() => Date.now());
  const plugins: Plugin[] = [];
  const listeners = new Map<keyof Hooks, Set<(arg: never) => void>>();
  const modules: { module: Module<string, unknown>; api: unknown }[] = [];
  const manifest$ = createStore<Manifest | null>(null);
  const facts$ = createStore<Facts>({});
  const started$ = createStore(false);
  const configSettled$ = createStore(false);
  let appFacts: Facts = {};
  let pluginFacts: Facts = {};
  let info: AppInfo | null = null;
  let installId: string | undefined;
  let installHash: string | undefined;
  let starting: Promise<StartResult> | null = null;
  let identity: Identity | null = null;
  let checkingIn: Promise<boolean> | null = null;
  /** Bumped by every config load, so a late answer never overwrites a newer one. */
  let configSeq = 0;

  const error = (where: string, err: unknown, plugin?: string) => {
    try {
      if (options.onError) options.onError({ where, error: err, ...(plugin ? { plugin } : {}) });
      else if ((globalThis as { __DEV__?: boolean }).__DEV__)
        console.warn(`[platform] ${plugin ? `${plugin}: ` : ''}${where}`, err);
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
    if (!storage) throw new PlatformSetupError('No platform plugin: add one with use() before start().');
    return storage;
  };
  const prefix = `platform:${options.app}:`;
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
    // The installs table shows the decision the app acts on: check in once it is final (after
    // the manifest arrived and the store lookup finished), not only on start.
    if (hook === 'onUpdateOutcome' && info) void checkIn();
  };

  const runtime: Runtime = {
    app: options.app,
    timeouts,
    manifest$,
    facts$,
    started$,
    configSettled$,
    info() {
      if (!info) throw new PlatformSetupError('IAUTI Platform is not started yet.');
      return info;
    },
    installId: () => installId,
    context: () => EvalContextFactory.of(runtime.info(), installId, installHash, now()),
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
    if (!source || !info) return StartResultFactory.local(manifest$.get());
    const loaded = info;
    const TIMED_OUT = Symbol('timed out');
    const load = (async () => source.load(loaded))();
    const raw = await within<unknown>(timeouts.config, load, TIMED_OUT, 'config', source.name);
    if (raw === TIMED_OUT) {
      // Too slow for this start, but not lost: apply it when it arrives (the next refresh would
      // otherwise get a 304 for it and keep the stale cache).
      const seq = ++configSeq;
      void load.then(
        async (late) => {
          if (seq !== configSeq) return;
          const manifest = parseManifest(late);
          if (!manifest) return;
          manifest$.set(manifest);
          await storage.set('manifest', manifest);
          emit('onConfig', StartResultFactory.remote(manifest));
        },
        () => {},
      );
    } else configSeq++;
    const manifest = raw === undefined || raw === TIMED_OUT ? null : parseManifest(raw);
    if (raw !== undefined && raw !== TIMED_OUT && raw !== null && !manifest)
      error('config', new Error('Not an IAUTI Platform v1 manifest; keeping the cached one.'), source.name);
    if (manifest) {
      manifest$.set(manifest);
      await storage.set('manifest', manifest);
      emit('onConfig', StartResultFactory.remote(manifest));
      return StartResultFactory.remote(manifest);
    }
    const cached = manifest$.get();
    emit('onConfig', StartResultFactory.local(cached));
    return StartResultFactory.local(cached);
  };

  const doStart = async (): Promise<StartResult> => {
    const platform = port('platform');
    if (!platform) throw new PlatformSetupError('No platform plugin: add reactNativePlatform() or memoryPlatform().');
    for (const { module } of modules)
      for (const name of module.requires ?? [])
        if (name === 'feedbackSinks' ? sinks().length === 0 : !port(name))
          throw new PlatformSetupError(`Module "${module.key}" needs a ${name} plugin.`);

    const base = await within(timeouts.config, (async () => platform.info())(), null, 'platform.info');
    info = { platform: 'unknown', version: '0.0.0', ...(base ?? {}), app: options.app };
    installId = (await storage.get<string>('installId')) ?? undefined;
    if (!installId) {
      installId = runtime.randomId();
      await storage.set('installId', installId);
    }
    installHash = sha256Hex(installId);
    identity = await storage.get<Identity>('identity');
    const session = (await storage.get<SessionRecord>('session')) ?? SessionRecordFactory.unseen(now());
    await storage.set('session', SessionRecordFactory.next(session));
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
    let result: StartResult;
    try {
      result = await fetchRemote();
    } finally {
      configSettled$.set(true);
    }
    void checkIn();
    return result;
  };

  const snapshot = async (): Promise<PresenceSnapshot | null> => {
    if (!info || !installId) return null;
    const session = await storage.get<SessionRecord>('session');
    const manifest = manifest$.get();
    // Prefer the updates module's decision: it includes the store version lookup.
    const tracked = modules.find((m) => m.module.key === 'updates')?.api as { get?(): UpdateResult } | undefined;
    const current = tracked?.get?.();
    const update = !manifest
      ? null
      : current && current.reason !== 'no_manifest'
        ? current
        : evaluateUpdate(manifest, runtime.context(), facts$.get());
    return presenceSnapshot({
      installId,
      app: {
        id: info.app,
        platform: info.platform,
        version: info.version,
        build: info.build,
        osVersion: info.osVersion,
        locale: info.locale,
        region: info.region,
        installSource: info.installSource,
      },
      sessions: session?.sessions ?? 1,
      firstSeenAt: session?.firstSeenAt ?? now(),
      now: now(),
      update: update ? { outcome: update.outcome, ruleId: update.ruleId, target: update.target } : null,
      identity,
    });
  };

  const sendCheckIn = async (force: boolean): Promise<boolean> => {
    const sink = port('presence');
    if (!sink) return false;
    const snap = await snapshot();
    if (!snap) return false;
    const key = presenceKey(snap);
    const last = await storage.get<{ key: string; at: number }>('presence');
    const interval = options.presenceIntervalMs ?? PRESENCE_INTERVAL_MS;
    if (!checkInDue(last, key, now(), interval, force)) return false;
    const ok = await within(
      PRESENCE_TIMEOUT_MS,
      (async () => {
        await sink.report(snap);
        return true;
      })(),
      false,
      'presence',
      sink.name,
    );
    if (ok) await storage.set('presence', { key, at: now() });
    return ok;
  };

  const checkIn = (opts: { force?: boolean } = {}): Promise<boolean> => {
    // One at a time; a forced call after a running one still goes out.
    const run = async () => {
      if (checkingIn) await checkingIn.catch(() => false);
      return sendCheckIn(opts.force ?? false);
    };
    const p = run();
    checkingIn = p;
    return p.finally(() => {
      if (checkingIn === p) checkingIn = null;
    });
  };

  const self = {
    runtime,
    use(plugin: Plugin) {
      if (plugin.apiVersion > PLUGIN_API_VERSION) {
        error(
          'use',
          new PlatformSetupError(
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
        throw new PlatformSetupError(`Module "${module.key}" was added twice.`);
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
      const result = await fetchRemote();
      void checkIn();
      return result;
    },
    async identify(next: Identity) {
      const merged: Identity = {
        ...(identity ?? {}),
        ...next,
        ...(identity?.traits || next.traits ? { traits: { ...identity?.traits, ...next.traits } } : {}),
      };
      // A new token without its type: the old type described the old token.
      if (next.pushToken !== undefined && next.pushTokenType === undefined) delete merged.pushTokenType;
      identity = merged;
      await storage.set('identity', merged);
      if (info) await checkIn({ force: true });
    },
    async resetIdentity() {
      identity = null;
      await storage.remove('identity');
      if (info) await checkIn({ force: true });
    },
    checkIn,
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
  return self as unknown as Platform<object>;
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
