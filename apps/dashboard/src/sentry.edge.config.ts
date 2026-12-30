import * as Sentry from '@sentry/nextjs';
import { sentryOptions } from '@/lib/observability';

Sentry.init({ ...sentryOptions, integrations: [Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] })] });
