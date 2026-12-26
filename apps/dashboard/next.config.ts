import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The workspace pins TypeScript 7 (native, no JS API), which `next build` cannot drive.
  // Types are checked by `pnpm typecheck` (tsc) instead.
  typescript: { ignoreBuildErrors: true },
  // The theme and the server modules ship TypeScript source (no build step).
  transpilePackages: ['@iauti/platform-theme', '@iauti/platform-billing', '@iauti/platform-notifications', '@iauti/platform-mail', '@iauti/platform-team', '@iauti/platform-push'],
};

export default nextConfig;
