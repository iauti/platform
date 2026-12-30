import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/observability';

// No tunnel: proxy.ts sends signed-out requests to /login before a tunnel route would run, so
// browser events go straight to Sentry's EU ingest (ad blockers may drop some).
Sentry.init({ ...sentryOptions });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
