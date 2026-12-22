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
  type FeedbackReport,
  type Plugin,
  type PresenceSnapshot,
  type SinkMeta,
} from '@iauti/platform';

/** The hosted IAUTI Platform Cloud API. Self-hosters pass their own `host`. */
export const PLATFORM_CLOUD_HOST = 'https://vrikczqbetcgztgczzlt.supabase.co/functions/v1/platform-api';

type Fetch = typeof fetch;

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
  /** 5xx / 429 / network: try again later. Other errors are final. */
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
                const body = meta?.installId ? { report, installId: meta.installId } : { report };
                const response = await call('POST', '/v1/reports', body);
                check(response, 'report');
                const reply = (await response.json().catch(() => null)) as { threadToken?: unknown } | null;
                return typeof reply?.threadToken === 'string' ? { threadToken: reply.threadToken } : {};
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
