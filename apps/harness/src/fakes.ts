/**
 * The offline stand-ins every scenario runs on: an in-memory manifest source, a fake HTTP endpoint
 * behind the SDK's own webhookSink, a ThreadSource, a store version lookup and a StoreKit review
 * module. All plain TypeScript, so test/catalogue.test.ts drives the same code.
 */
import {
  createStore,
  definePlugin,
  type FeedbackReport,
  type Manifest,
  type Plugin,
  type ThreadMessage,
} from '@iauti/platform';
import type { TransportMode } from './scenarios/types';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The manifest as JSON text, as a CDN would serve it, after `delayMs`. `null`: there is none. */
export function memoryConfig(manifest: Manifest | null, delayMs = 0): Plugin {
  return definePlugin({
    name: 'harness-config',
    provides: {
      configSource: {
        name: 'harness-config',
        async load() {
          if (delayMs > 0) await sleep(delayMs);
          return manifest === null ? null : JSON.stringify(manifest);
        },
      },
    },
  });
}

/** What the App Store serves now; `null` is a failed lookup. */
export function fakeStoreVersion(version: string | null): Plugin {
  return definePlugin({
    name: 'fake-store',
    provides: { storeVersion: { name: 'fake-store', latestVersion: async () => version } },
  });
}

export interface TransportEntry {
  n: number;
  /** HTTP status, or `offline` when the request never left. */
  status: number | 'offline';
  reportId: string;
  kind: string;
  attachments: number;
  context: Record<string, string>;
  /** The whole body as sent, to check nothing private is in it. */
  body: string;
}

const response = (status: number, body: unknown) =>
  ({ status, ok: status >= 200 && status < 300, json: async () => body }) as unknown as Response;

/** A team reply in markdown (replies follow the markdown rule, spec §11). */
export const TEAM_REPLY = [
  'Thanks! **PDF export** ships in 2.1:',
  '',
  '1. Open a document',
  '2. Tap *Share → PDF*',
  '',
  'Details in the [help center](https://example.com/help).',
].join('\n');

export function fakeThreads(now: () => number) {
  const threads = new Map<string, ThreadMessage[]>();
  const iso = () => new Date(now()).toISOString();
  return {
    /** Called by the fake endpoint for an accepted report: the team has already answered. */
    open(report: FeedbackReport): string {
      const token = `thread-${report.id.slice(0, 8)}`;
      threads.set(token, [
        { id: `${token}-1`, from: 'user', body: report.message, at: report.createdAt },
        { id: `${token}-2`, from: 'team', body: TEAM_REPLY, at: iso() },
      ]);
      return token;
    },
    plugin: definePlugin({
      name: 'fake-threads',
      provides: {
        threadSource: {
          name: 'fake-threads',
          messages: async (token) => [...(threads.get(token) ?? [])],
          async reply(token, body) {
            const list = threads.get(token);
            if (!list) throw new Error('unknown thread');
            list.push({ id: `${token}-${list.length + 1}`, from: 'user', body, at: iso() });
          },
        },
      },
    }),
  };
}
export type FakeThreads = ReturnType<typeof fakeThreads>;

/**
 * A `fetch` for webhookSink: `ok` answers 200 with a thread token, `offline` throws like a dead
 * network, the others answer that status (429 retried, 413 / 415 final).
 */
export function fakeTransport(initial: TransportMode, threads: FakeThreads) {
  const mode$ = createStore<TransportMode>(initial);
  const log$ = createStore<TransportEntry[]>([]);
  const fetch = (async (_url: string, init?: RequestInit) => {
    const report = JSON.parse(String(init?.body)) as FeedbackReport;
    const mode = mode$.get();
    const entry = (status: TransportEntry['status']): TransportEntry => ({
      n: log$.get().length + 1,
      status,
      reportId: report.id,
      kind: report.kind,
      attachments: report.attachments.length,
      context: report.context,
      body: String(init?.body),
    });
    if (mode === 'offline') {
      log$.set([...log$.get(), entry('offline')]);
      throw new TypeError('Network request failed');
    }
    const status = mode === 'ok' ? 200 : Number(mode);
    log$.set([...log$.get(), entry(status)]);
    if (status === 200) return response(200, { id: report.id, threadToken: threads.open(report) });
    return response(status, { error: status === 413 ? 'payload_too_large' : status === 415 ? 'unsupported_media_type' : 'rate_limited' });
  }) as typeof globalThis.fetch;
  return { mode$, log$, fetch, setMode: (m: TransportMode) => mode$.set(m) };
}
export type FakeTransport = ReturnType<typeof fakeTransport>;

/** expo-store-review's shape: available, and counts the prompts it "shows". */
export function fakeStoreReview() {
  const shown$ = createStore(0);
  return {
    shown$,
    module: {
      isAvailableAsync: async () => true,
      requestReview: async () => shown$.set(shown$.get() + 1),
    },
  };
}
export type FakeStoreReview = ReturnType<typeof fakeStoreReview>;
