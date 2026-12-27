/**
 * Sentry, when the app already has it. No dependency on @sentry/*: pass your `Sentry` object.
 *
 * - `tagRules`: every Sentry event carries `platform.rule`, `platform.outcome`, `platform.manifest`,
 *   so crashes split by rule and rollout bucket.
 * - `linkEvents`: reports carry `sentry.event` (the last event id) in their visible context, so
 *   a bug report links to the crash the user just saw.
 * - `mirrorFeedback`: reports also go to Sentry User Feedback, next to your other sinks.
 * - `promptOnError`: every error Sentry captures may raise a feedback prompt (manifest
 *   `feedback.onError`), and the report links to that event.
 */
import { definePlugin, type CapturedError, type ErrorSource, type FeedbackReport, type Plugin } from '@iauti/platform';

/** The parts of a Sentry event `promptOnError` reads. It never changes the event. */
export interface SentryEventLike {
  event_id?: string;
  /** Unset for errors; `transaction`, `feedback`… for the rest. */
  type?: string;
  level?: string;
  exception?: { values?: { type?: string }[] };
}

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
  linkEvents?: boolean;
  mirrorFeedback?: boolean;
  /** Offer the feedback form after an error Sentry captures (needs `addEventProcessor`). Default false. */
  promptOnError?: boolean;
}

/** An error event (not a transaction or a feedback): what it threw, never the message. */
export function capturedError(event: SentryEventLike): CapturedError | null {
  if (!event || event.type) return null;
  const values = event.exception?.values ?? [];
  if (values.length === 0 && event.level !== 'error' && event.level !== 'fatal') return null;
  // Sentry lists chained exceptions innermost first; the last one is what was thrown.
  const errorName = values[values.length - 1]?.type;
  return { ...(errorName ? { errorName } : {}), ...(event.event_id ? { eventId: event.event_id } : {}) };
}

/** Sentry's captured errors as an ErrorSource. One event processor, added on the first subscribe. */
function errorSource(Sentry: SentryLike): ErrorSource {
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
            const error = capturedError(event);
            // Outside Sentry's pipeline, so the app's prompt UI can never delay or break the event.
            if (error) void Promise.resolve().then(() => listeners.forEach((l) => l(error)));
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
  const { tagRules = true, linkEvents = true, mirrorFeedback = false, promptOnError = false } = options;
  let manifestVersion: number | undefined;
  const provides: NonNullable<Plugin['provides']> = {};
  if (promptOnError && Sentry.addEventProcessor) provides.errorSource = errorSource(Sentry);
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
    ...(linkEvents && Sentry.lastEventId
      ? {
          context: (): Record<string, string> => {
            const id = Sentry.lastEventId?.();
            return id ? { 'sentry.event': id } : {};
          },
        }
      : {}),
    ...(Object.keys(provides).length ? { provides } : {}),
  });
}
