import {
  EvalContextFactory,
  FEEDBACK_TRIGGERS,
  resolveFeedbackConfig,
  type FeedbackConfig,
  type FeedbackTriggerConfig,
} from '../evaluate';
import type { FeedbackKind, FeedbackScreenshotMode, FeedbackTrigger } from '../manifest';
import {
  isRetryable,
  ReportAppFactory,
  ReportUpdateFactory,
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

/** Why `submit()` refused a draft before queueing it. */
export type SubmitInvalidReason = 'empty' | 'too_long' | 'invalid_email' | 'email_required' | 'disabled';

export type SubmitResult =
  | { status: 'sent'; id: string; threadToken?: string }
  /** Saved on the device; the queue sends it when the sink is reachable again. */
  | { status: 'queued'; id: string }
  | { status: 'invalid'; error: SubmitInvalidReason }
  | { status: 'failed'; id: string };

/** Builds what `feedback.submit()` resolves to, one method per status. */
export class SubmitResultFactory {
  /** The primary sink took the report; `threadToken` when it opened a reply thread. */
  static sent(id: string, threadToken?: string): SubmitResult {
    return { status: 'sent', id, ...(threadToken ? { threadToken } : {}) };
  }

  /** Kept in the offline queue for a later try. */
  static queued(id: string): SubmitResult {
    return { status: 'queued', id };
  }

  /** Refused before queueing. */
  static invalid(error: SubmitInvalidReason): SubmitResult {
    return { status: 'invalid', error };
  }

  /** The primary sink refused it for good. */
  static failed(id: string): SubmitResult {
    return { status: 'failed', id };
  }
}

/**
 * A moment to offer the feedback form: the user shook the device, took a screenshot, or an error
 * happened. For `action: 'ask'` the app shows its own "Something went wrong. Tell us what
 * happened?" first; for `form` it opens the form straight away. A report sent while the prompt is
 * up carries it as context (`trigger`, `error.name`, `sentry.event`).
 */
export interface FeedbackPrompt {
  trigger: FeedbackTrigger;
  /** `ask`: ask first; `form`: open the feedback form directly. */
  action: 'ask' | 'form';
  /** When it was raised (ms). */
  at: number;
  /** The kind the form starts on, when the manifest sets one for this trigger. */
  kind?: FeedbackKind;
  /**
   * The screen captured when the trigger fired (`screenshot: 'attach'`). Pre-attach it in the form
   * and let the user remove it; it is sent only if it is in the draft the user sends.
   */
  screenshot?: Attachment;
  /** How the form treats screenshots for this trigger: `attach` (see `screenshot`), `offer`, `off`. */
  screenshotMode: FeedbackScreenshotMode;
  /** The error tracker's event id (Sentry), when there is one. */
  eventId?: string;
  /** The error's type, e.g. `TypeError`. Never its message. */
  errorName?: string;
  /** Who reported the error: `sentry`, `boundary`, or what the app passed. */
  source?: string;
}

/** What a prompt raised after an error knows about it. Identifier-like values only. */
export type FeedbackPromptError = Pick<FeedbackPrompt, 'eventId' | 'errorName' | 'source'>;

/** Builds the prompts `feedback.prompt$` carries. */
export class FeedbackPromptFactory {
  /**
   * `trigger` fired at `at` and its manifest settings `config` ask for `action`. `screenshot` is
   * the screen captured for `screenshot: 'attach'`; `error` the details of the error behind it.
   */
  static raised(
    trigger: FeedbackTrigger,
    action: 'ask' | 'form',
    config: FeedbackTriggerConfig,
    at: number,
    screenshot: Attachment | null = null,
    error: FeedbackPromptError = {},
  ): FeedbackPrompt {
    return {
      trigger,
      action,
      at,
      ...(config.kind ? { kind: config.kind } : {}),
      ...(screenshot ? { screenshot } : {}),
      screenshotMode: config.screenshot,
      ...(error.eventId ? { eventId: error.eventId } : {}),
      ...(error.errorName ? { errorName: error.errorName } : {}),
      ...(error.source ? { source: error.source } : {}),
    };
  }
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

/** A switch the user can flip on their device ("Shake to report a bug"), per spec §9.1. */
export interface FeedbackTriggerSwitch {
  trigger: FeedbackTrigger;
  on: boolean;
}

export interface Thread {
  token: string;
  reportId: string;
  createdAt: number;
  unread: number;
}

export class ThreadFactory {
  /** A sink opened a reply thread for `reportId` at `at`: nothing to read yet. */
  static opened(token: string, reportId: string, at: number): Thread {
    return { token, reportId, createdAt: at, unread: 0 };
  }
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
  /** Calls back on a shake while the shake trigger is on (manifest and user). Returns an unsubscribe. */
  onShake(listener: () => void): () => void;
  /**
   * The current prompt (shake, screenshot or error), or null. Subscribing listens for shakes and
   * system screenshots while those triggers are on. Cleared by `dismissPrompt()` and by a submitted
   * report.
   */
  prompt$: Store<FeedbackPrompt | null>;
  /**
   * After an error (caught exception, error boundary): raise an error prompt when the error trigger
   * is on, the client has started, and no error prompt was raised within the cooldown. Only
   * `error.name` is kept, never the message or stack. True when a prompt is raised (with
   * `screenshot: 'attach'` it arrives once the screen is captured).
   */
  reportError(error: unknown, options?: ReportErrorOptions): boolean;
  /**
   * The app detected a shake or a system screenshot itself: raise that trigger's prompt when it is
   * on. Resolves to whether one was raised.
   */
  trigger(trigger: 'shake' | 'screenshot'): Promise<boolean>;
  /** Whether a trigger fires: on in the manifest, feedback enabled, and not switched off by the user. */
  triggerEnabled(trigger: FeedbackTrigger): boolean;
  /**
   * The user's own switch for a trigger, kept on the device. Applies only where the manifest sets
   * `userCanDisable`; the manifest's `off` always wins.
   */
  setTriggerEnabled(trigger: FeedbackTrigger, on: boolean): Promise<void>;
  /** The switches a form should show: triggers that are on in the manifest and `userCanDisable`. */
  switches$: Store<FeedbackTriggerSwitch[]>;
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
const USER_OFF_KEY = 'feedback.triggersOff';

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
        resolveFeedbackConfig(rt.manifest$.get(), rt.started$.get() ? rt.context() : EvalContextFactory.notStarted(), rt.facts$.get()),
      );
      const pending$ = createStore(0);
      const threads$ = createStore<Thread[]>([]);
      const promptValue$ = createStore<FeedbackPrompt | null>(null);
      /** Triggers the user switched off on this device. */
      const userOff$ = createStore<FeedbackTrigger[]>([]);
      const triggerOn = (trigger: FeedbackTrigger, c: FeedbackConfig = config$.get()) => {
        const t = c.triggers[trigger];
        return c.enabled && t.action !== 'off' && !(t.userCanDisable && userOff$.get().includes(trigger));
      };
      const switches$ = derived([config$, userOff$], () => {
        const c = config$.get();
        if (!c.enabled) return [];
        return FEEDBACK_TRIGGERS.filter((t) => c.triggers[t].action !== 'off' && c.triggers[t].userCanDisable).map(
          (trigger) => ({ trigger, on: !userOff$.get().includes(trigger) }),
        );
      });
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
          app: ReportAppFactory.of(info),
          ...(update && update.reason !== 'no_manifest'
            ? { update: ReportUpdateFactory.of(update, manifest?.manifestVersion) }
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
              await saveThreads([...threads$.get(), ThreadFactory.opened(result.threadToken, item.report.id, rt.now())]);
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
          action: prompt.action,
          ...(prompt.errorName ? { errorName: prompt.errorName } : {}),
          ...(prompt.eventId ? { eventId: prompt.eventId } : {}),
          ...(prompt.source ? { source: prompt.source } : {}),
          ...(prompt.screenshot ? { screenshot: true } : {}),
        });
      };

      /**
       * Raises `trigger`'s prompt as the manifest configures it. With `screenshot: 'attach'` the
       * screen is captured first, at trigger time, before anything covers it.
       */
      const fire = async (trigger: FeedbackTrigger, at = rt.now(), error: FeedbackPromptError = {}) => {
        const t = config$.get().triggers[trigger];
        if (t.action === 'off') return;
        const shot = t.screenshot === 'attach' ? await api.captureScreen() : null;
        raise(FeedbackPromptFactory.raised(trigger, t.action, t, at, shot, error));
      };

      /** Subscribe while `want()` holds; follows manifest changes and the user's switches. */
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
        const unsubConfig = config$.subscribe(sync);
        const unsubUser = userOff$.subscribe(sync);
        sync();
        return () => {
          unsubConfig();
          unsubUser();
          off?.();
          off = null;
        };
      };

      // Shakes and screenshots feed prompt$ only while someone watches it, so the sensors stay off otherwise.
      let watchers = 0;
      let stopSources: (() => void) | null = null;
      const watchSources = () => {
        const stopShake = api.onShake(() => void fire('shake'));
        const screenshots = rt.port('platform')?.onScreenshot;
        const stopScreenshots = screenshots
          ? whileConfig((c) => triggerOn('screenshot', c), () => screenshots(() => void fire('screenshot')))
          : () => {};
        return () => {
          stopShake();
          stopScreenshots();
        };
      };
      const prompt$: Store<FeedbackPrompt | null> = {
        get: promptValue$.get,
        subscribe(listener) {
          const unsub = promptValue$.subscribe(listener);
          if (watchers++ === 0) stopSources = watchSources();
          let done = false;
          return () => {
            if (done) return;
            done = true;
            unsub();
            if (--watchers === 0) {
              stopSources?.();
              stopSources = null;
            }
          };
        },
      };

      const api = {
        config$,
        prompt$,
        switches$,
        pending$,
        threads$,
        setContext(context: Record<string, string>) {
          staticContext = { ...staticContext, ...context };
        },
        preview: build,
        async submit(draft: FeedbackDraft): Promise<SubmitResult> {
          const config = config$.get();
          if (!config.enabled) return SubmitResultFactory.invalid('disabled');
          const message = draft.message.trim();
          if (!message) return SubmitResultFactory.invalid('empty');
          if (message.length > config.maxLength) return SubmitResultFactory.invalid('too_long');
          const email = draft.email?.trim();
          if (config.email === 'required' && !email) return SubmitResultFactory.invalid('email_required');
          if (email && config.email !== 'hidden' && !EMAIL.test(email)) return SubmitResultFactory.invalid('invalid_email');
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
          if (outcome?.ok) return SubmitResultFactory.sent(report.id, outcome.threadToken);
          if (outcome && outcome.final) return SubmitResultFactory.failed(report.id);
          return SubmitResultFactory.queued(report.id);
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
          return whileConfig((c) => triggerOn('shake', c), () => subscribe(listener));
        },
        async trigger(trigger: 'shake' | 'screenshot') {
          if (!triggerOn(trigger)) return false;
          await fire(trigger);
          return true;
        },
        triggerEnabled: (trigger: FeedbackTrigger) => triggerOn(trigger),
        async setTriggerEnabled(trigger: FeedbackTrigger, on: boolean) {
          const current = userOff$.get();
          const next = on ? current.filter((t) => t !== trigger) : current.includes(trigger) ? current : [...current, trigger];
          if (next === current) return;
          userOff$.set(next);
          await rt.storage.set(USER_OFF_KEY, next);
        },
        reportError(error: unknown, options: ReportErrorOptions = {}) {
          if (!rt.started$.get() || !triggerOn('error')) return false;
          const now = rt.now();
          if (lastErrorPromptAt !== null && now - lastErrorPromptAt < errorCooldownMs) return false;
          // Leave a prompt the user may be answering right now (a fresh shake) alone.
          const current = promptValue$.get();
          if (current && now - current.at < errorCooldownMs) return false;
          lastErrorPromptAt = now;
          const errorName = errorNameOf(error);
          const eventId = tokenOf(options.eventId);
          const source = tokenOf(options.source);
          void fire('error', now, { eventId, errorName, source });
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
          const off = await rt.storage.get<unknown>(USER_OFF_KEY);
          if (Array.isArray(off)) userOff$.set(FEEDBACK_TRIGGERS.filter((t) => off.includes(t)));
          const source = rt.port('errorSource');
          if (source)
            whileConfig(
              (c) => triggerOn('error', c),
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
