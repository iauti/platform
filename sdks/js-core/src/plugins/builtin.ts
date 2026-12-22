/** Plugins every runtime can use: no platform code, only fetch. */
import type { Manifest } from '../manifest';
import {
  definePlugin,
  retryable,
  type AppInfo,
  type FeedbackReport,
  type KeyValueStorage,
  type Plugin,
} from '../plugin';

type Fetch = typeof fetch;
const getFetch = (f?: Fetch): Fetch => {
  const resolved = f ?? (globalThis as { fetch?: Fetch }).fetch;
  if (!resolved) throw new Error('No fetch available: pass one in the plugin options.');
  return resolved;
};

/**
 * The manifest from any HTTPS URL: a CDN, GitHub raw, S3, your own site. `{app}` and `{platform}`
 * in the URL are replaced. Reading it sends nothing but the request itself.
 */
export function staticConfig(options: {
  url: string;
  headers?: Record<string, string>;
  fetch?: Fetch;
}): Plugin {
  return definePlugin({
    name: 'static-config',
    provides: {
      configSource: {
        name: 'static-config',
        async load(info: AppInfo) {
          const url = options.url.replace('{app}', encodeURIComponent(info.app)).replace('{platform}', info.platform);
          const response = await getFetch(options.fetch)(url, {
            headers: { accept: 'application/json', ...options.headers },
            cache: 'no-cache',
          } as RequestInit);
          if (response.status === 404) return null;
          if (!response.ok) throw new Error(`manifest HTTP ${response.status}`);
          return response.text();
        },
      },
    },
  });
}

/** A manifest shipped inside the app: offline defaults, tests, or apps without a server. */
export function bundledConfig(manifest: Manifest | string): Plugin {
  return definePlugin({
    name: 'bundled-config',
    provides: { configSource: { name: 'bundled-config', load: async () => manifest } },
  });
}

/**
 * POST each report as JSON (spec §11) to your endpoint. 5xx and network errors are retried;
 * 4xx are final. `Idempotency-Key` is the report id.
 */
export function webhookSink(options: {
  url: string;
  headers?: Record<string, string>;
  name?: string;
  acceptsAttachments?: boolean;
  fetch?: Fetch;
}): Plugin {
  const name = options.name ?? 'webhook';
  return definePlugin({
    name,
    provides: {
      feedbackSink: {
        name,
        acceptsAttachments: options.acceptsAttachments ?? true,
        async submit(report: FeedbackReport) {
          let response: Response;
          try {
            response = await getFetch(options.fetch)(options.url, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'idempotency-key': report.id,
                ...options.headers,
              },
              body: JSON.stringify(report),
            });
          } catch (err) {
            throw retryable(err);
          }
          if (response.status >= 500 || response.status === 429)
            throw retryable(new Error(`webhook HTTP ${response.status}`));
          if (!response.ok) throw new Error(`webhook HTTP ${response.status}`);
          const body = (await response.json().catch(() => null)) as { threadToken?: unknown } | null;
          return typeof body?.threadToken === 'string' ? { threadToken: body.threadToken } : {};
        },
      },
    },
  });
}

/** The App Store's live version via the public iTunes lookup. iOS / macOS only. */
export function itunesLookup(options: { country?: string; fetch?: Fetch } = {}): Plugin {
  return definePlugin({
    name: 'itunes-lookup',
    provides: {
      storeVersion: {
        name: 'itunes-lookup',
        async latestVersion(info) {
          if (!info.bundleId || (info.platform !== 'ios' && info.platform !== 'macos')) return null;
          const country = options.country ?? info.region?.toLowerCase() ?? 'us';
          const url = `https://itunes.apple.com/lookup?bundleId=${encodeURIComponent(info.bundleId)}&country=${country}`;
          const response = await getFetch(options.fetch)(url);
          if (!response.ok) return null;
          const body = (await response.json()) as { results?: { version?: string }[] };
          return body.results?.[0]?.version ?? null;
        },
      },
    },
  });
}

export function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { dump(): Record<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    get: (key) => data.get(key) ?? null,
    set: (key, value) => void data.set(key, value),
    remove: (key) => void data.delete(key),
    dump: () => Object.fromEntries(data),
  };
}

/** A platform for tests, servers and scripts: fixed app info, in-memory storage. */
export function memoryPlatform(
  info: Omit<AppInfo, 'app'>,
  options: { storage?: KeyValueStorage; openUrl?: (url: string) => Promise<void> } = {},
): Plugin {
  return definePlugin({
    name: 'memory-platform',
    provides: {
      platform: {
        info: () => info,
        storage: options.storage ?? memoryStorage(),
        ...(options.openUrl ? { openUrl: options.openUrl } : {}),
      },
    },
  });
}

/** Collect reports in memory (tests, previews). */
export function memorySink(name = 'memory'): Plugin & { reports: FeedbackReport[] } {
  const reports: FeedbackReport[] = [];
  return Object.assign(
    definePlugin({
      name,
      provides: { feedbackSink: { name, submit: async (r) => void reports.push(r) } },
    }),
    { reports },
  );
}
