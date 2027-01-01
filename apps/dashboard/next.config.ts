import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';
import { readdirSync } from 'node:fs';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin({
  requestConfig: './src/i18n/request.ts',
  // Literal types for the English messages, so t() arguments are checked (see scripts/message-types.mjs).
  experimental: {
    createMessagesDeclaration: readdirSync('./messages/en').filter((f) => f.endsWith('.json')).map((f) => `./messages/en/${f}`),
  },
});

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The workspace pins TypeScript 7 (native, no JS API), which `next build` cannot drive.
  // Types are checked by `pnpm typecheck` (tsc) instead.
  typescript: { ignoreBuildErrors: true },
  // The theme and the server modules ship TypeScript source (no build step).
  transpilePackages: ['@iauti/platform-theme', '@iauti/platform-ui', '@iauti/platform-billing', '@iauti/platform-notifications', '@iauti/platform-mail', '@iauti/platform-team', '@iauti/platform-push'],
};

// Sentry: source maps upload only when SENTRY_AUTH_TOKEN is set (Vercel env); otherwise the build
// skips it.
export default withSentryConfig(withNextIntl(nextConfig), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
});
