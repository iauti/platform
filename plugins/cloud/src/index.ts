/**
 * IAUTI Platform Cloud (or your self-hosted IAUTI Platform server): one plugin for the manifest, feedback,
 * reply threads and install check-ins, authenticated with the project's public key.
 *
 * ```ts
 * createPlatform({ app: 'suitcase' })
 *   .use(reactNativePlatform())
 *   .use(platformCloud({ key: 'ipk_…' }))            // or { key, host: 'https://<ref>.supabase.co/functions/v1/platform-api' }
 *   .with(updates()).with(feedback())
 * ```
 */
import {
  definePlugin,
  retryable,
  SinkResultFactory,
  type FeedbackReport,
  type Plugin,
  type PresenceSnapshot,
  type SinkMeta,
} from '@iauti/platform';

/** The body of `POST /v1/reports`. */
export interface ReportUpload {
  report: FeedbackReport;
  /** Links the report to the install that checked in (installs table). */
  installId?: string;
}

export class ReportUploadFactory {
  /** `report` as the cloud stores it, with the sender's install id when the runtime knows it. */
  static of(report: FeedbackReport, installId?: string): ReportUpload {
    return { report, ...(installId ? { installId } : {}) };
  }
}

/** The hosted IAUTI Platform Cloud API. Self-hosters pass their own `host`. */
export const PLATFORM_CLOUD_HOST = 'https://vrikczqbetcgztgczzlt.supabase.co/functions/v1/platform-api';

type Fetch = typeof fetch;

/** What the API stores per report (server/supabase/functions/platform-api/limits.ts). */
export const CLOUD_ATTACHMENT_LIMITS = {
  count: 3,
  bytes: 5 * 1024 * 1024,
  types: ['image/png', 'image/jpeg', 'image/webp'],
} as const;

const decodedBytes = (data: string) => Math.floor((data.length * 3) / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);

/**
 * Keep the attachments the API takes (images, up to 5 MB, three at most), so one oversized
 * screenshot drops only itself instead of the API refusing the whole report with 413 / 415.
 */
export function cloudAttachments(attachments: FeedbackReport['attachments']): FeedbackReport['attachments'] {
  return attachments
    .filter((a) => (CLOUD_ATTACHMENT_LIMITS.types as readonly string[]).includes(a.contentType.toLowerCase()))
    .filter((a) => (a.data ? decodedBytes(a.data) <= CLOUD_ATTACHMENT_LIMITS.bytes : Boolean(a.url)))
    .slice(0, CLOUD_ATTACHMENT_LIMITS.count);
}

export interface PlatformCloudOptions {
  /** The project's public key (`ipk_…`) from the dashboard. Safe to ship in the app. */
  key: string;
  /** Base URL of the API. Default: IAUTI Platform Cloud. */
  host?: string;
  /** Leave out pieces you get elsewhere (e.g. keep Firebase Remote Config for the manifest). */
  config?: boolean;
  feedback?: boolean;
  threads?: boolean;
  /** Install check-ins (versions in use, identify). Default true. */
  presence?: boolean;
  fetch?: Fetch;
}

export function platformCloud(options: PlatformCloudOptions): Plugin {
  const host = (options.host ?? PLATFORM_CLOUD_HOST).replace(/\/+$/, '');
  const doFetch: Fetch = options.fetch ?? ((...args) => fetch(...args));
  let etag: string | null = null;
  let lastManifest: string | null = null;

  const call = async (method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}) => {
    try {
      return await doFetch(`${host}${path}`, {
        method,
        headers: {
          'x-platform-key': options.key,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch (err) {
      throw retryable(err);
    }
  };
  /**
   * 5xx / 429 (rate limited, `retry-after`) / network: try again later; the feedback queue backs off.
   * Other errors are final: 400 malformed, 401 unknown key, 413 too large, 415 not an image.
   */
  const check = (response: Response, what: string) => {
    if (response.ok || response.status === 304) return;
    const err = new Error(`${what}: HTTP ${response.status}`);
    throw response.status >= 500 || response.status === 429 ? retryable(err) : err;
  };

  return definePlugin({
    name: 'platform-cloud',
    provides: {
      ...(options.config === false
        ? {}
        : {
            configSource: {
              name: 'platform-cloud',
              async load() {
                const response = await call('GET', '/v1/manifest', undefined, etag ? { 'if-none-match': etag } : {});
                check(response, 'manifest');
                if (response.status === 304 && lastManifest) return lastManifest;
                lastManifest = await response.text();
                etag = response.headers.get('etag');
                return lastManifest;
              },
            },
          }),
      ...(options.feedback === false
        ? {}
        : {
            feedbackSink: {
              name: 'platform-cloud',
              acceptsAttachments: true,
              async submit(report: FeedbackReport, meta?: SinkMeta) {
                // The install id links the report to the install that checked in (installs table).
                const fitted = { ...report, attachments: cloudAttachments(report.attachments) };
                const response = await call('POST', '/v1/reports', ReportUploadFactory.of(fitted, meta?.installId));
                check(response, 'report');
                const reply = (await response.json().catch(() => null)) as { threadToken?: unknown } | null;
                // Any string is a token here, the empty one included.
                return typeof reply?.threadToken === 'string'
                  ? SinkResultFactory.threaded(reply.threadToken)
                  : SinkResultFactory.unthreaded();
              },
            },
          }),
      ...(options.threads === false
        ? {}
        : {
            threadSource: {
              name: 'platform-cloud',
              async messages(token: string) {
                const response = await call('GET', `/v1/threads/${encodeURIComponent(token)}`);
                if (response.status === 404) return [];
                check(response, 'thread');
                return (await response.json()) as never;
              },
              async reply(token: string, body: string) {
                check(await call('POST', `/v1/threads/${encodeURIComponent(token)}`, { body }), 'reply');
              },
            },
          }),
      ...(options.presence === false
        ? {}
        : {
            presence: {
              name: 'platform-cloud',
              async report(snapshot: PresenceSnapshot) {
                check(await call('POST', '/v1/check-in', snapshot), 'check-in');
              },
            },
          }),
    },
  });
}
