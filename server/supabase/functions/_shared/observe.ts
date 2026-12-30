// Error reporting for the edge functions (Sentry, EU region). Errors only, no tracing: the app
// API answers every app start, so nothing here runs on the success path. Without SENTRY_DSN
// (local runs, self-hosting) every call is a no-op. No personal data: no request bodies, headers,
// IPs or keys; only the function, the route and the error.
import * as Sentry from 'npm:@sentry/deno@11.30.0';

const dsn = Deno.env.get('SENTRY_DSN') ?? '';
if (dsn) {
  Sentry.init({
    dsn,
    defaultIntegrations: false,
    sendDefaultPii: false,
    environment: Deno.env.get('SENTRY_ENVIRONMENT') ?? 'production',
    tracesSampleRate: 0,
  });
}

/** Reports one unexpected error and waits briefly so the event leaves before the worker ends. */
export async function reportError(fn: string, err: unknown, extra: Record<string, string> = {}): Promise<void> {
  if (!dsn) return;
  Sentry.withScope((scope) => {
    scope.setTag('function', fn);
    for (const [k, v] of Object.entries(extra)) scope.setTag(k, v);
    Sentry.captureException(err);
  });
  await Sentry.flush(2000);
}

/**
 * Reports a logged error event (`log.error` of billing, team and push) by name only; its fields
 * stay in the function log, since they may hold ids. Runs after the response when the runtime
 * allows it.
 */
export function reportEvent(fn: string, event: string): void {
  if (!dsn) return;
  const sent = reportError(fn, new Error(event), { event });
  (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(sent);
}
