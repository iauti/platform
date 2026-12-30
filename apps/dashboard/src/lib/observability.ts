/**
 * Error and performance monitoring (Sentry, EU region) and the launch funnel. Everything here is a
 * no-op while `NEXT_PUBLIC_SENTRY_DSN` is unset, so local runs, tests and self-hosted dashboards
 * send nothing. No personal data: `sendDefaultPii` stays off (no IP, cookies or request bodies),
 * user ids are never attached, and Session Replay is not used (privacy §1).
 */
import * as Sentry from '@sentry/nextjs';

export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;

const isProduction = process.env.NODE_ENV === 'production';
const configuredRate = Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE);

/**
 * Share of requests traced: 0.2 in production (override with the env var), all of them locally.
 * The funnel is counted with metrics, which are never sampled.
 */
export const TRACES_SAMPLE_RATE = Number.isFinite(configuredRate) && process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ? configuredRate : isProduction ? 0.2 : 1;

/** Options shared by the browser, server and edge `Sentry.init()`. Environment comes from Vercel. */
export const sentryOptions = {
  dsn: SENTRY_DSN,
  enabled: Boolean(SENTRY_DSN),
  tracesSampleRate: TRACES_SAMPLE_RATE,
  sendDefaultPii: false,
} as const;

/** The steps of the launch funnel, counted as the `funnel.step` metric with a `step` attribute. */
export type FunnelStep = 'app_created' | 'rule_published' | 'checkout_started' | 'withdrawal_confirmed';

/** Counts one funnel step, with only non-personal attributes such as the plan. */
export function funnel(step: FunnelStep, attributes: Record<string, string | number | boolean> = {}) {
  if (!SENTRY_DSN) return;
  Sentry.metrics.count('funnel.step', 1, { attributes: { step, ...attributes } });
}
