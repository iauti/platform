/**
 * Builds the IAUTI Platform client for one scenario case. No React Native here: the app passes
 * reactNativePlatform and storeReview in, the tests pass memoryPlatform and a plain presenter.
 */
import {
  createPlatform,
  createStore,
  feedback,
  memoryStorage,
  notices,
  review,
  updates,
  webhookSink,
  type AppInfo,
  type KeyValueStorage,
  type Plugin,
  type WritableStore,
} from '@iauti/platform';
import {
  fakeStoreReview,
  fakeStoreVersion,
  fakeThreads,
  fakeTransport,
  memoryConfig,
  type FakeStoreReview,
  type FakeThreads,
  type FakeTransport,
} from './fakes';
import type { Case, Scenario } from './scenarios/types';

export const APP = 'harness';
const prefix = `platform:${APP}:`;

export interface Env {
  platform(info: Omit<AppInfo, 'app'>, storage: KeyValueStorage, openUrl: (url: string) => Promise<void>): Plugin;
  review(module: FakeStoreReview['module']): Plugin;
}

/**
 * One scenario case as the user plays it: the device storage, the clock and the fakes. A restart
 * rebuilds the client on the same session, like relaunching the app.
 */
export interface Session {
  scenario: Scenario;
  case: Case;
  storage: KeyValueStorage;
  /** Minutes skipped with "Skip 1 h", in ms. */
  offset$: WritableStore<number>;
  now(): number;
  threads: FakeThreads;
  transport: FakeTransport;
  review: FakeStoreReview;
  /** URLs the app asked the platform to open (store pages, notice links). */
  opened$: WritableStore<string[]>;
  /** Errors the runtime swallowed (sink failures, timeouts). */
  errors$: WritableStore<string[]>;
  /** What each review moment returned, in order (the panel and the gate both add to it). */
  reviews$: WritableStore<string[]>;
  /** Notices the user dismissed on this device; kept across restarts like the storage. */
  dismissed$: WritableStore<string[]>;
  /** Messages of errors the steps raised: none may appear in a request. */
  errorMessages: string[];
  advance(minutes: number): void;
}

export function createSession(scenario: Scenario, c: Case, previous?: Session): Session {
  const keep = !!(previous && scenario.keepStorage && previous.scenario.id === scenario.id);
  const offset$ = keep ? previous!.offset$ : createStore(0);
  const now = () => Date.parse(c.now) + offset$.get();
  const threads = keep ? previous!.threads : fakeThreads(now);
  const storage = keep ? previous!.storage : memoryStorage();
  if (!keep) seedStorage(storage, c);
  const transport = keep ? previous!.transport : fakeTransport(c.transport ?? 'ok', threads);
  if (keep && c.transport) transport.setMode(c.transport);
  return {
    scenario,
    case: c,
    storage,
    offset$,
    now,
    threads,
    transport,
    review: keep ? previous!.review : fakeStoreReview(),
    opened$: keep ? previous!.opened$ : createStore<string[]>([]),
    errors$: createStore<string[]>([]),
    reviews$: createStore<string[]>([]),
    dismissed$: keep ? previous!.dismissed$ : createStore<string[]>([]),
    errorMessages: keep ? previous!.errorMessages : [],
    advance(minutes: number) {
      offset$.set(offset$.get() + minutes * 60_000);
    },
  };
}

/** What an earlier launch left on the device: install id, sessions, review prompts, dismissals, cache. */
export function seedStorage(storage: KeyValueStorage, c: Case) {
  const set = (key: string, value: unknown) => storage.set(prefix + key, JSON.stringify(value));
  set('installId', c.installId);
  if (c.history) {
    // The runtime counts this launch on start.
    set('session', { sessions: c.history.sessions - 1, firstSeenAt: Date.parse(c.history.firstSeenAt) });
    set('review.prompts', c.history.prompts);
  }
  if (c.dismissedNotices?.length) set('notices.dismissed', c.dismissedNotices);
  if (c.cached) set('manifest', c.cached);
}

/** The device the SDK sees: every key set, absent ones as `undefined`, so nothing real leaks in. */
export function deviceInfo(c: Case, locale?: string): Omit<AppInfo, 'app'> {
  const d = c.device;
  return {
    platform: d.platform,
    version: d.version,
    build: d.build,
    osVersion: d.osVersion,
    region: d.region,
    locale: d.locale ?? locale,
    installSource: d.installSource,
    bundleId: 'com.iautilabs.platform.harness',
  };
}

export function buildClient(session: Session, env: Env, options: { locale?: string } = {}) {
  const c = session.case;
  let ops = createPlatform({
    app: APP,
    now: session.now,
    onError: (e) => {
      const message = e.error instanceof Error ? e.error.message : String(e.error);
      session.errors$.set([...session.errors$.get(), `${e.plugin ? `${e.plugin}: ` : ''}${e.where}: ${message}`].slice(-20));
    },
  })
    .use(
      env.platform(deviceInfo(c, options.locale), session.storage, async (url) => {
        session.opened$.set([...session.opened$.get(), url]);
      }),
    )
    .use(memoryConfig(c.manifest, c.configDelayMs))
    .use(webhookSink({ url: 'https://harness.invalid/v1/reports', fetch: session.transport.fetch }))
    .use(session.threads.plugin)
    .use(env.review(session.review.module));
  if ('storeVersion' in c) ops = ops.use(fakeStoreVersion(c.storeVersion ?? null));
  const client = ops.with(updates()).with(notices()).with(feedback()).with(review());
  if (c.facts) client.setFacts(c.facts);
  return client;
}
export type HarnessOps = ReturnType<typeof buildClient>;
