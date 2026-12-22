/**
 * Sentry, when the app already has it. No dependency on @sentry/*: pass your `Sentry` object.
 *
 * - `tagRules`: every Sentry event carries `platform.rule`, `platform.outcome`, `platform.manifest`,
 *   so crashes split by rule and rollout bucket.
 * - `linkEvents`: reports carry `sentry.event` (the last event id) in their visible context, so
 *   a bug report links to the crash the user just saw.
 * - `mirrorFeedback`: reports also go to Sentry User Feedback, next to your other sinks.
 */
import { definePlugin, type FeedbackReport, type Plugin } from '@iauti/platform';

export interface SentryLike {
  setTag(key: string, value: string): void;
  lastEventId?(): string | undefined;
  captureFeedback?(
    feedback: { message: string; email?: string; name?: string; associatedEventId?: string; tags?: Record<string, string> },
    hint?: { attachments?: { filename: string; data: Uint8Array | string; contentType?: string }[] },
  ): unknown;
}

export interface SentryPluginOptions {
  tagRules?: boolean;
  linkEvents?: boolean;
  mirrorFeedback?: boolean;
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
  const { tagRules = true, linkEvents = true, mirrorFeedback = false } = options;
  let manifestVersion: number | undefined;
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
    ...(mirrorFeedback && Sentry.captureFeedback
      ? {
          provides: {
            feedbackSink: {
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
            },
          },
        }
      : {}),
  });
}
