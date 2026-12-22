/**
 * AppOps Cloud (or your self-hosted AppOps server): one plugin for the manifest, feedback,
 * reply threads and install check-ins, authenticated with the project's public key.
 *
 * ```ts
 * createAppOps({ app: 'suitcase' })
 *   .use(reactNativePlatform())
 *   .use(appOpsCloud({ key: 'aop_…' }))            // or { key, host: 'https://<ref>.supabase.co/functions/v1/appops-api' }
 *   .with(updates()).with(feedback())
 * ```
 */
import { definePlugin, retryable, type FeedbackReport, type Plugin, type PresenceSnapshot } from '@appops/core';

/** The hosted AppOps Cloud API. Self-hosters pass their own `host`. */
export const APPOPS_CLOUD_HOST = 'https://vrikczqbetcgztgczzlt.supabase.co/functions/v1/appops-api';

type Fetch = typeof fetch;

export interface AppOpsCloudOptions {
  /** The project's public key (`aop_…`) from the dashboard. Safe to ship in the app. */
  key: string;
  /** Base URL of the API. Default: AppOps Cloud. */
  host?: string;
  /** Leave out pieces you get elsewhere (e.g. keep Firebase Remote Config for the manifest). */
  config?: boolean;
  feedback?: boolean;
  threads?: boolean;
  /** Install check-ins (versions in use, identify). Default true. */
  presence?: boolean;
  fetch?: Fetch;
}

export function appOpsCloud(options: AppOpsCloudOptions): Plugin {
  const host = (options.host ?? APPOPS_CLOUD_HOST).replace(/\/+$/, '');
  const doFetch: Fetch = options.fetch ?? ((...args) => fetch(...args));
  let etag: string | null = null;
  let lastManifest: string | null = null;

  const call = async (method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}) => {
    try {
      return await doFetch(`${host}${path}`, {
        method,
        headers: {
          'x-appops-key': options.key,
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
    name: 'appops-cloud',
    provides: {
      ...(options.config === false
        ? {}
        : {
            configSource: {
              name: 'appops-cloud',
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
              name: 'appops-cloud',
              acceptsAttachments: true,
              async submit(report: FeedbackReport) {
                const response = await call('POST', '/v1/reports', { report });
                check(response, 'report');
                const body = (await response.json().catch(() => null)) as { threadToken?: unknown } | null;
                return typeof body?.threadToken === 'string' ? { threadToken: body.threadToken } : {};
              },
            },
          }),
      ...(options.threads === false
        ? {}
        : {
            threadSource: {
              name: 'appops-cloud',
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
              name: 'appops-cloud',
              async report(snapshot: PresenceSnapshot) {
                check(await call('POST', '/v1/check-in', snapshot), 'check-in');
              },
            },
          }),
    },
  });
}
