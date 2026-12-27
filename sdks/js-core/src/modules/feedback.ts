import { resolveFeedbackConfig, type FeedbackConfig } from '../evaluate';
import type { FeedbackKind } from '../manifest';
import {
  isRetryable,
  type Attachment,
  type FeedbackReport,
  type FeedbackSink,
  type ThreadMessage,
} from '../plugin';
import { derived, type Module, type Runtime } from '../runtime';
import { createStore, type Store } from '../store';
import type { UpdatesApi } from './updates';

export interface FeedbackDraft {
  kind?: FeedbackKind;
  message: string;
  email?: string | null;
  /** Shown to the user in the preview. Flat strings only. */
  context?: Record<string, string>;
  attachments?: Attachment[];
}

export type SubmitResult =
  | { status: 'sent'; id: string; threadToken?: string }
  /** Saved on the device; the queue sends it when the sink is reachable again. */
  | { status: 'queued'; id: string }
  | { status: 'invalid'; error: 'empty' | 'too_long' | 'invalid_email' | 'email_required' | 'disabled' }
  | { status: 'failed'; id: string };

/**
 * A moment to offer the feedback form: the user shook the device, or an error happened. The app
 * shows its own "Something went wrong. Tell us what happened?" and opens the form; a report sent
 * while the prompt is up carries it as context (`trigger`, `error.name`, `sentry.event`).
 */
export interface FeedbackPrompt {
  trigger: 'shake' | 'error';
  /** When it was raised (ms). */
  at: number;
  /** The error tracker's event id (Sentry), when there is one. */
  eventId?: string;
  /** The error's type, e.g. `TypeError`. Never its message. */
  errorName?: string;
  /** Who reported the error: `sentry`, `boundary`, or what the app passed. */
  source?: string;
}

export interface ReportErrorOptions {
  /** The Sentry event id of this error, so the report links to the crash. */
  eventId?: string;
  /** A short label for where it came from (`boundary`, `sync`). */
  source?: string;
}

export interface FeedbackOptions {
  /** At most one error prompt per this many ms, so an error loop never spams the user. Default 5 min. */
  errorCooldownMs?: number;
}

export interface Thread {
  token: string;
  reportId: string;
  createdAt: number;
  unread: number;
}

export interface FeedbackApi {
  config$: Store<FeedbackConfig>;
  /** Reports waiting in the offline queue. */
  pending$: Store<number>;
  threads$: Store<Thread[]>;
  /** Context added to every report (screen, plan…). Shown to the user before sending. */
  setContext(context: Record<string, string>): void;
  /** Exactly what a sink would receive. Show it to the user before they send. */
  preview(draft: FeedbackDraft): Promise<FeedbackReport>;
  submit(draft: FeedbackDraft): Promise<SubmitResult>;
  /** Try the queue again (app foreground, connectivity back). */
  flush(): Promise<void>;
  captureScreen(): Promise<Attachment | null>;
  /** Calls back on a shake when the manifest enables shake. Returns an unsubscribe. */
  onShake(listener: () => void): () => void;
  /**
   * The current prompt (shake or error), or null. Subscribing listens for shakes when the manifest
   * sets `feedback.shake`. Cleared by `dismissPrompt()` and by a submitted report.
   */
  prompt$: Store<FeedbackPrompt | null>;
  /**
   * After an error (caught exception, error boundary): raise an error prompt when the manifest sets
   * `feedback.onError`, the client has started, and no error prompt was raised within the cooldown.
   * Only `error.name` is kept, never the message or stack. True when a prompt was raised.
   */
  reportError(error: unknown, options?: ReportErrorOptions): boolean;
  /** The user declined or closed the form: forget the prompt. */
  dismissPrompt(): void;
  /** Needs a ThreadSource plugin. */
  messages(token: string): Promise<ThreadMessage[]>;
  reply(token: string, body: string): Promise<boolean>;
  markRead(token: string): Promise<void>;
  refreshThreads(): Promise<void>;
}

interface QueueItem {
  report: FeedbackReport;
  /** Sink names still to deliver to. */
  pending: string[];
  attempts: number;
  nextAt: number;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ATTACHMENT_MAX_BYTES = 8 * 1024 * 1024;
const MAX_ATTEMPTS = 20;
const backoff = (attempts: number) => Math.min(2 ** attempts * 30_000, 6 * 3_600_000);
const base64Bytes = (data: string) => Math.floor((data.length * 3) / 4);
const ERROR_COOLDOWN_MS = 5 * 60_000;
/** Identifier-like values only: an error type, an event id, a label. Anything else may be a message. */
const ERROR_NAME = /^[A-Za-z_$][\w$.]{0,63}$/;
const TOKEN = /^[\w.:-]{1,64}$/;

function errorNameOf(error: unknown): string | undefined {
  const name = typeof error === 'object' && error !== null ? (error as { name?: unknown }).name : undefined;
  return typeof name === 'string' && ERROR_NAME.test(name) ? name : undefined;
}
const tokenOf = (value: unknown) => (typeof value === 'string' && TOKEN.test(value) ? value : undefined);

/** The context a report gets when it is sent while a prompt is up. */
function promptContext(prompt: FeedbackPrompt | null): Record<string, string> {
  if (!prompt) return {};
  return {
    trigger: prompt.trigger,
    ...(prompt.errorName ? { 'error.name': prompt.errorName } : {}),
    ...(prompt.source ? { 'error.source': prompt.source } : {}),
    ...(prompt.eventId ? { 'sentry.event': prompt.eventId } : {}),
  };
}

export function feedback(options: FeedbackOptions = {}): Module<'feedback', FeedbackApi> {
  const errorCooldownMs = options.errorCooldownMs ?? ERROR_COOLDOWN_MS;
  return {
    key: 'feedback',
    requires: ['feedbackSinks'],
    create(rt: Runtime) {
      const config$ = derived([rt.manifest$, rt.facts$, rt.started$], () =>
        resolveFeedbackConfig(rt.manifest$.get(), rt.started$.get() ? rt.context() : { platform: '', version: '0', now: 0 }, rt.facts$.get()),
      );
      const pending$ = createStore(0);
      const threads$ = createStore<Thread[]>([]);
      const promptValue$ = createStore<FeedbackPrompt | null>(null);
      let lastErrorPromptAt: number | null = null;
      let staticContext: Record<string, string> = {};
      let queue: QueueItem[] = [];
      let flushing: Promise<void> | null = null;
      /** How the primary sink took each report submitted this session. */
      const primaryOutcome = new Map<string, { ok: true; threadToken?: string } | { ok: false; final: boolean }>();

      const save = async () => {
        pending$.set(queue.length);
        await rt.storage.set('feedback.queue', queue);
      };
      const saveThreads = (threads: Thread[]) => {
        threads$.set(threads);
        return rt.storage.set('feedback.threads', threads);
      };

      const build = async (draft: FeedbackDraft): Promise<FeedbackReport> => {
        const info = rt.info();
        const update = rt.module<UpdatesApi>('updates')?.get();
        const manifest = rt.manifest$.get();
        const pluginContext = await rt.reportContext();
        const email = draft.email?.trim() || null;
        return {
          id: rt.randomId(),
          kind: draft.kind ?? 'bug',
          message: draft.message.trim(),
          email: config$.get().email === 'hidden' ? null : email,
          // The prompt's event id wins over the plugin's lastEventId(): it is the error the user saw.
          context: { ...pluginContext, ...promptContext(promptValue$.get()), ...staticContext, ...draft.context },
          attachments: (draft.attachments ?? []).filter(
            (a) => !a.data || base64Bytes(a.data) <= ATTACHMENT_MAX_BYTES,
          ),
          app: {
            id: info.app,
            platform: info.platform,
            version: info.version,
            ...(info.build !== undefined ? { build: info.build } : {}),
            ...(info.osVersion ? { osVersion: info.osVersion } : {}),
            ...(info.locale ? { locale: info.locale } : {}),
            ...(info.installSource ? { installSource: info.installSource } : {}),
          },
          ...(update && update.reason !== 'no_manifest'
            ? {
                update: {
                  outcome: update.outcome,
                  ...(update.ruleId ? { ruleId: update.ruleId } : {}),
                  ...(manifest?.manifestVersion !== undefined
                    ? { manifestVersion: manifest.manifestVersion }
                    : {}),
                },
              }
            : {}),
          createdAt: new Date(rt.now()).toISOString(),
        };
      };

      const upload = async (item: QueueItem) => {
        const store = rt.port('attachmentStore');
        if (!store) return;
        for (const a of item.report.attachments) {
          if (!a.data || a.url) continue;
          const { url } = await store.upload(a, { id: item.report.id, app: item.report.app });
          a.bytes ??= base64Bytes(a.data);
          a.url = url;
          a.data = null;
        }
      };

      const forSink = (report: FeedbackReport, sink: FeedbackSink): FeedbackReport =>
        sink.acceptsAttachments === false
          ? { ...report, attachments: [] }
          : report;

      const deliver = async (item: QueueItem, sinks: FeedbackSink[]): Promise<boolean> => {
        try {
          await upload(item);
        } catch (err) {
          rt.error('attachments.upload', err, rt.port('attachmentStore')?.name);
          if (!isRetryable(err)) item.report.attachments = item.report.attachments.filter((a) => a.url);
          else return false;
        }
        let retry = false;
        const primary = sinks[0]?.name;
        for (const name of [...item.pending]) {
          const sink = sinks.find((s) => s.name === name);
          if (!sink) {
            item.pending = item.pending.filter((n) => n !== name);
            continue;
          }
          try {
            const installId = rt.installId();
            const result = (await sink.submit(forSink(item.report, sink), installId ? { installId } : {})) ?? {};
            item.pending = item.pending.filter((n) => n !== name);
            if (name === primary)
              primaryOutcome.set(item.report.id, { ok: true, ...(result.threadToken ? { threadToken: result.threadToken } : {}) });
            if (result.threadToken)
              await saveThreads([
                ...threads$.get(),
                { token: result.threadToken, reportId: item.report.id, createdAt: rt.now(), unread: 0 },
              ]);
            rt.emit('onReportSent', { id: item.report.id, sink: name, primary: name === primary });
          } catch (err) {
            const willRetry = isRetryable(err) && item.attempts + 1 < MAX_ATTEMPTS;
            if (willRetry) retry = true;
            else item.pending = item.pending.filter((n) => n !== name);
            if (name === primary) primaryOutcome.set(item.report.id, { ok: false, final: !willRetry });
            rt.emit('onReportFailed', { id: item.report.id, sink: name, willRetry, error: err });
            rt.error(`sink ${name}`, err, name);
          }
        }
        return !retry;
      };

      const flush = () => {
        flushing ??= (async () => {
          const sinks = rt.sinks();
          for (const item of [...queue]) {
            if (item.nextAt > rt.now()) continue;
            const done = await deliver(item, sinks);
            if (done || item.pending.length === 0) queue = queue.filter((q) => q !== item);
            else {
              item.attempts += 1;
              item.nextAt = rt.now() + backoff(item.attempts);
            }
            await save();
          }
        })().finally(() => {
          flushing = null;
        });
        return flushing;
      };

      const raise = (prompt: FeedbackPrompt) => {
        promptValue$.set(prompt);
        rt.emit('onFeedbackPrompt', {
          trigger: prompt.trigger,
          ...(prompt.errorName ? { errorName: prompt.errorName } : {}),
          ...(prompt.eventId ? { eventId: prompt.eventId } : {}),
          ...(prompt.source ? { source: prompt.source } : {}),
        });
      };

      /** Subscribe while `want()` holds for the resolved config; follows manifest changes. */
      const whileConfig = (want: (c: FeedbackConfig) => boolean, subscribe: () => () => void) => {
        let off: (() => void) | null = null;
        const sync = () => {
          const on = want(config$.get());
          if (on && !off) off = subscribe();
          if (!on && off) {
            off();
            off = null;
          }
        };
        const unsub = config$.subscribe(sync);
        sync();
        return () => {
          unsub();
          off?.();
          off = null;
        };
      };

      // Shakes feed prompt$ only while someone watches it, so the accelerometer stays off otherwise.
      let watchers = 0;
      let stopShake: (() => void) | null = null;
      const prompt$: Store<FeedbackPrompt | null> = {
        get: promptValue$.get,
        subscribe(listener) {
          const unsub = promptValue$.subscribe(listener);
          if (watchers++ === 0)
            stopShake = api.onShake(() => raise({ trigger: 'shake', at: rt.now() }));
          let done = false;
          return () => {
            if (done) return;
            done = true;
            unsub();
            if (--watchers === 0) {
              stopShake?.();
              stopShake = null;
            }
          };
        },
      };

      const api = {
        config$,
        prompt$,
        pending$,
        threads$,
        setContext(context: Record<string, string>) {
          staticContext = { ...staticContext, ...context };
        },
        preview: build,
        async submit(draft: FeedbackDraft): Promise<SubmitResult> {
          const config = config$.get();
          if (!config.enabled) return { status: 'invalid', error: 'disabled' };
          const message = draft.message.trim();
          if (!message) return { status: 'invalid', error: 'empty' };
          if (message.length > config.maxLength) return { status: 'invalid', error: 'too_long' };
          const email = draft.email?.trim();
          if (config.email === 'required' && !email) return { status: 'invalid', error: 'email_required' };
          if (email && config.email !== 'hidden' && !EMAIL.test(email))
            return { status: 'invalid', error: 'invalid_email' };
          const report = await build(draft);
          promptValue$.set(null);
          const sinks = rt.sinks();
          queue.push({ report, pending: sinks.map((s) => s.name), attempts: 0, nextAt: 0 });
          await save();
          rt.emit('onReportQueued', { id: report.id, kind: report.kind });
          if (flushing) await flushing;
          await flush();
          const outcome = primaryOutcome.get(report.id);
          primaryOutcome.delete(report.id);
          if (outcome?.ok)
            return { status: 'sent', id: report.id, ...(outcome.threadToken ? { threadToken: outcome.threadToken } : {}) };
          if (outcome && outcome.final) return { status: 'failed', id: report.id };
          return { status: 'queued', id: report.id };
        },
        flush,
        async captureScreen() {
          const capture = rt.port('platform')?.captureScreen;
          if (!capture || !config$.get().screenshot) return null;
          return rt.within(3000, (async () => capture())(), null, 'captureScreen');
        },
        onShake(listener: () => void) {
          const subscribe = rt.port('platform')?.onShake;
          if (!subscribe) return () => {};
          return whileConfig((c) => c.enabled && c.shake, () => subscribe(listener));
        },
        reportError(error: unknown, options: ReportErrorOptions = {}) {
          const config = config$.get();
          if (!rt.started$.get() || !config.enabled || !config.onError) return false;
          const now = rt.now();
          if (lastErrorPromptAt !== null && now - lastErrorPromptAt < errorCooldownMs) return false;
          // Leave a prompt the user may be answering right now (a fresh shake) alone.
          const current = promptValue$.get();
          if (current && now - current.at < errorCooldownMs) return false;
          lastErrorPromptAt = now;
          const errorName = errorNameOf(error);
          const eventId = tokenOf(options.eventId);
          const source = tokenOf(options.source);
          raise({
            trigger: 'error',
            at: now,
            ...(eventId ? { eventId } : {}),
            ...(errorName ? { errorName } : {}),
            ...(source ? { source } : {}),
          });
          return true;
        },
        dismissPrompt() {
          promptValue$.set(null);
        },
        async messages(token: string) {
          const source = rt.port('threadSource');
          if (!source) return [];
          return rt.within(10_000, (async () => source.messages(token))(), [], 'thread.messages', source.name);
        },
        async reply(token: string, body: string) {
          const source = rt.port('threadSource');
          if (!source || !body.trim()) return false;
          try {
            await source.reply(token, body.trim());
            return true;
          } catch (err) {
            rt.error('thread.reply', err, source.name);
            return false;
          }
        },
        async markRead(token: string) {
          const seen = (await rt.storage.get<Record<string, string>>('feedback.seen')) ?? {};
          seen[token] = new Date(rt.now()).toISOString();
          await rt.storage.set('feedback.seen', seen);
          await saveThreads(threads$.get().map((t) => (t.token === token ? { ...t, unread: 0 } : t)));
        },
        async refreshThreads() {
          const source = rt.port('threadSource');
          if (!source) return;
          const seen = (await rt.storage.get<Record<string, string>>('feedback.seen')) ?? {};
          const next = await Promise.all(
            threads$.get().map(async (t) => {
              const messages = await api.messages(t.token);
              const after = seen[t.token] ?? '';
              return { ...t, unread: messages.filter((m) => m.from === 'team' && m.at > after).length };
            }),
          );
          await saveThreads(next);
        },
        _init: async () => {
          queue = (await rt.storage.get<QueueItem[]>('feedback.queue')) ?? [];
          pending$.set(queue.length);
          threads$.set((await rt.storage.get<Thread[]>('feedback.threads')) ?? []);
          const source = rt.port('errorSource');
          if (source)
            whileConfig(
              (c) => c.enabled && c.onError,
              () => {
                try {
                  return source.onError((e) =>
                    api.reportError({ name: e?.errorName }, { ...(e?.eventId ? { eventId: e.eventId } : {}), source: source.name }),
                  );
                } catch (err) {
                  rt.error('errorSource.onError', err, source.name);
                  return () => {};
                }
              },
            );
          void flush();
        },
      };
      return api;
    },
    async start(api) {
      await (api as FeedbackApi & { _init(): Promise<void> })._init();
    },
  };
}
