/**
 * Sentry, when the app already has it. No dependency on @sentry/*: pass your `Sentry` object.
 *
 * - `tagRules`: every Sentry event carries `platform.rule`, `platform.outcome`, `platform.manifest`,
 *   so crashes split by rule and rollout bucket.
 * - `linkEvents`: reports carry `sentry.event` (the last event id) in their visible context, so
 *   a bug report links to the crash the user just saw.
 * - `mirrorFeedback`: reports also go to Sentry User Feedback, next to your other sinks.
 * - `promptOnError`: an error the user ran into may raise a feedback prompt (manifest
 *   `feedback.onError`), and the report links to that event. Pass a `sentryErrors()` forwarder
 *   and wrap your `beforeSend` with its `beforeSend`, so events you drop or sample out never
 *   prompt or link; `true` uses an event processor, which runs before `beforeSend` and cannot tell.
 *   Only unhandled errors prompt by default (`prompt: 'unhandled'`): a caught request failure or a
 *   logged `console.error` is linked but never asks the user about something they did not see.
 */
import { CapturedErrorFactory, definePlugin, type CapturedError, type ErrorSource, type FeedbackReport, type Plugin } from '@iauti/platform';

/** The parts of a Sentry event `promptOnError` reads. It never changes the event. */
export interface SentryEventLike {
  event_id?: string;
  /** Unset for errors; `transaction`, `feedback`… for the rest. */
  type?: string;
  level?: string;
  exception?: { values?: { type?: string; mechanism?: { handled?: boolean; type?: string } }[] };
}

/**
 * Which captured errors raise the feedback prompt: `unhandled` (default) only errors nothing
 * caught (a render crash, an unhandled rejection: Sentry marks them `mechanism.handled: false`);
 * `all` every error event, including caught and logged ones.
 */
export type SentryPromptMode = 'unhandled' | 'all';

/** What `sentryErrors()` takes. */
export interface SentryErrorsOptions {
  /** Which forwarded errors raise the prompt. Every forwarded error is still linked. Default `unhandled`. */
  prompt?: SentryPromptMode;
}

/**
 * Whether the user ran into this error: an exception nothing caught, which Sentry marks
 * `handled: false`. A `captureException` you call yourself, a caught request failure or a logged
 * `console.error` is handled.
 */
export function isUnhandledEvent(event: SentryEventLike): boolean {
  return event.exception?.values?.some((value) => value.mechanism?.handled === false) ?? false;
}

/** Whether an error event raises the prompt under `mode`. */
const prompts = (event: SentryEventLike, mode: SentryPromptMode): boolean => mode === 'all' || isUnhandledEvent(event);

export interface SentryLike {
  setTag(key: string, value: string): void;
  lastEventId?(): string | undefined;
  captureFeedback?(
    feedback: { message: string; email?: string; name?: string; associatedEventId?: string; tags?: Record<string, string> },
    hint?: { attachments?: { filename: string; data: Uint8Array | string; contentType?: string }[] },
  ): unknown;
  /**
   * Sentry types its processors with its own `Event` (a stricter `level` union, promise returns);
   * the plugin's processor only reads a few fields, so any Sentry SDK's `addEventProcessor` fits.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any Sentry SDK's processor type
  addEventProcessor?(processor: (event: any, hint?: any) => any): void;
}

export interface SentryPluginOptions {
  tagRules?: boolean;
  /**
   * Add `sentry.event` to the report context. With a `sentryErrors()` forwarder as
   * `promptOnError`, that is the last error forwarded from `beforeSend` (never a dropped one);
   * otherwise `Sentry.lastEventId()`. Default true.
   */
  linkEvents?: boolean;
  mirrorFeedback?: boolean;
  /**
   * Offer the feedback form after an error Sentry sends. Default false.
   *
   * - a `sentryErrors()` forwarder: only events your `beforeSend` forwards raise a prompt. Use it
   *   whenever `beforeSend` filters, scrubs to null, or `sampleRate` < 1.
   * - `true`: an event processor (needs `addEventProcessor`) sees every captured error, including
   *   ones `beforeSend` or sampling drop later, so the report may link an event Sentry never got.
   *   Only for apps without a `beforeSend` filter.
   */
  promptOnError?: boolean | SentryErrors;
  /** With `promptOnError: true`: which errors raise the prompt. Default `unhandled`. A forwarder has its own. */
  prompt?: SentryPromptMode;
}

/** A Sentry `beforeSend`: the event, or null to drop it (sync or async). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any Sentry SDK's event and hint types
export type BeforeSendLike<E = any, H = any> = (event: E, hint: H) => E | null | PromiseLike<E | null>;

/** Captured errors forwarded from your Sentry `beforeSend`; see `sentryErrors()`. */
export interface SentryErrors extends ErrorSource {
  /**
   * Call from `beforeSend` with the event you are about to return (skip it when you return
   * null). Reads only the exception type and the event id; never changes the event or throws.
   */
  forward(event: SentryEventLike | null | undefined): void;
  /**
   * Your `beforeSend`, wrapped: runs it (or keeps the event when you have none), then forwards
   * what it returns. `Sentry.init({ beforeSend: errors.beforeSend(scrub) })`.
   */
  beforeSend<E extends SentryEventLike, H>(next?: BeforeSendLike<E, H>): (event: E, hint: H) => E | null | PromiseLike<E | null>;
  /** The id of the last error event forwarded, if any. */
  lastEventId(): string | undefined;
}

/**
 * A forwarder for `promptOnError`, mirroring the Swift and Kotlin `SentryErrors`:
 *
 * ```ts
 * const errors = sentryErrors();
 * Sentry.init({ beforeSend: errors.beforeSend(scrub) }); // or call errors.forward(out) yourself
 * ops.use(sentry(Sentry, { promptOnError: errors }));
 * ```
 *
 * Listeners run after `forward` returns, so the prompt UI never delays or breaks Sentry's pipeline.
 */
export function sentryErrors(options: SentryErrorsOptions = {}): SentryErrors {
  const mode = options.prompt ?? 'unhandled';
  const listeners = new Set<(e: CapturedError) => void>();
  let last: string | undefined;
  const forward = (event: SentryEventLike | null | undefined) => {
    try {
      const error = event ? capturedError(event) : null;
      if (!event || !error) return;
      if (error.eventId) last = error.eventId;
      if (listeners.size === 0 || !prompts(event, mode)) return;
      const current = [...listeners];
      void Promise.resolve().then(() => notify(current, error));
    } catch {
      /* never affect the event */
    }
  };
  return {
    name: 'sentry',
    forward,
    beforeSend(next) {
      return (event, hint) => {
        const out = next ? next(event, hint) : event;
        if (out && typeof (out as PromiseLike<unknown>).then === 'function')
          return (out as PromiseLike<typeof event | null>).then((resolved) => {
            forward(resolved);
            return resolved;
          });
        forward(out as typeof event | null);
        return out;
      };
    },
    lastEventId: () => last,
    onError(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Each listener on its own, so one that throws neither stops the others nor rejects unhandled. */
function notify(listeners: ((e: CapturedError) => void)[], error: CapturedError) {
  for (const listener of listeners)
    try {
      listener(error);
    } catch {
      /* the app's prompt UI failed; Sentry already has the event */
    }
}

function isForwarder(value: unknown): value is SentryErrors {
  return typeof value === 'object' && value !== null && typeof (value as SentryErrors).forward === 'function';
}

/** An error event (not a transaction or a feedback): what it threw, never the message. */
export function capturedError(event: SentryEventLike): CapturedError | null {
  if (!event || event.type) return null;
  const values = event.exception?.values ?? [];
  if (values.length === 0 && event.level !== 'error' && event.level !== 'fatal') return null;
  // Sentry lists chained exceptions innermost first; the last one is what was thrown.
  const errorName = values[values.length - 1]?.type;
  return CapturedErrorFactory.event(errorName, event.event_id);
}

/**
 * `promptOnError: true`: Sentry's captured errors as an ErrorSource. One event processor, added on
 * the first subscribe. It runs before `beforeSend`, so it also sees events that are dropped later.
 */
function errorSource(Sentry: SentryLike, mode: SentryPromptMode): ErrorSource {
  const listeners = new Set<(e: CapturedError) => void>();
  let added = false;
  return {
    name: 'sentry',
    onError(listener) {
      listeners.add(listener);
      if (!added) {
        added = true;
        Sentry.addEventProcessor?.((event: SentryEventLike) => {
          try {
            const error = prompts(event, mode) ? capturedError(event) : null;
            // Outside Sentry's pipeline, so the app's prompt UI can never delay or break the event.
            if (error) void Promise.resolve().then(() => notify([...listeners], error));
          } catch {
            /* never affect the event */
          }
          return event;
        });
      }
      return () => listeners.delete(listener);
    },
  };
}

function decodeBase64(data: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = data.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0,
    bits = 0,
    index = 0;
  for (const char of clean) {
    buffer = (buffer << 6) | alphabet.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = (buffer >> bits) & 0xff;
    }
  }
  return bytes.subarray(0, index);
}

export function sentry(Sentry: SentryLike, options: SentryPluginOptions = {}): Plugin {
  const { tagRules = true, linkEvents = true, mirrorFeedback = false, promptOnError = false, prompt = 'unhandled' } = options;
  let manifestVersion: number | undefined;
  const provides: NonNullable<Plugin['provides']> = {};
  const forwarder = isForwarder(promptOnError) ? promptOnError : undefined;
  if (forwarder) provides.errorSource = forwarder;
  else if (promptOnError === true && Sentry.addEventProcessor) provides.errorSource = errorSource(Sentry, prompt);
  // With a forwarder, only what `beforeSend` let through is linked: never fall back to lastEventId().
  const lastEventId = forwarder ? forwarder.lastEventId : Sentry.lastEventId ? () => Sentry.lastEventId?.() : undefined;
  if (mirrorFeedback && Sentry.captureFeedback)
    provides.feedbackSink = {
      name: 'sentry',
      async submit(report: FeedbackReport) {
        const event = report.context['sentry.event'];
        Sentry.captureFeedback?.(
          {
            message: `[${report.kind}] ${report.message}`,
            ...(report.email ? { email: report.email } : {}),
            ...(event ? { associatedEventId: event } : {}),
            tags: {
              'platform.report': report.id,
              ...(report.update?.ruleId ? { 'platform.rule': report.update.ruleId } : {}),
            },
          },
          {
            attachments: report.attachments
              .filter((a) => a.data)
              .map((a) => ({ filename: a.filename, contentType: a.contentType, data: decodeBase64(a.data ?? '') })),
          },
        );
      },
    };
  return definePlugin({
    name: 'sentry',
    hooks: tagRules
      ? {
          onConfig: ({ manifest }) => {
            manifestVersion = manifest?.manifestVersion;
            if (manifestVersion !== undefined) Sentry.setTag('platform.manifest', String(manifestVersion));
          },
          onUpdateOutcome: (result) => {
            Sentry.setTag('platform.outcome', result.outcome);
            Sentry.setTag('platform.rule', result.ruleId ?? 'none');
          },
        }
      : {},
    ...(linkEvents && lastEventId
      ? {
          context: (): Record<string, string> => {
            const id = lastEventId();
            return id ? { 'sentry.event': id } : {};
          },
        }
      : {}),
    ...(Object.keys(provides).length ? { provides } : {}),
  });
}
