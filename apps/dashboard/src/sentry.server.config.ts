import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/observability';

Sentry.init({
  ...sentryOptions,
  // Warnings and errors from the server log only; info logs may name accounts.
  integrations: [Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] })],
  _experiments: { agentSetupComplete: true },
});
