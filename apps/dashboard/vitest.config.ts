import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      '@/': fileURLToPath(new URL('./src/', import.meta.url)),
      // Tests run the SDK from source, like the app does in development. Its package.json first:
      // the bare alias below would otherwise swallow the subpath.
      '@iauti/platform/package.json': fileURLToPath(new URL('../../sdks/js-core/package.json', import.meta.url)),
      '@iauti/platform': fileURLToPath(new URL('../../sdks/js-core/src/index.ts', import.meta.url)),
      '@iauti/platform-editor/markdown': fileURLToPath(new URL('../../packages/editor/src/markdown.ts', import.meta.url)),
      '@iauti/platform-theme': fileURLToPath(new URL('../../packages/theme/src/index.ts', import.meta.url)),
      '@iauti/platform-billing': fileURLToPath(new URL('../../packages/billing/src/index.ts', import.meta.url)),
      '@iauti/platform-notifications': fileURLToPath(new URL('../../packages/notifications/src/index.ts', import.meta.url)),
      '@iauti/platform-mail': fileURLToPath(new URL('../../packages/mail/src/index.ts', import.meta.url)),
      '@iauti/platform-editor': fileURLToPath(new URL('../../packages/editor/src/index.ts', import.meta.url)),
    },
  },
  // next-intl imports 'next/navigation' without an extension; inlined, Vite resolves it.
  test: { include: ['test/**/*.test.{ts,tsx}'], server: { deps: { inline: ['next-intl'] } } },
});
