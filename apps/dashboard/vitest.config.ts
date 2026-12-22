import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      '@/': fileURLToPath(new URL('./src/', import.meta.url)),
      // Tests run the SDK from source, like the app does in development.
      '@appops/core': fileURLToPath(new URL('../../sdks/js-core/src/index.ts', import.meta.url)),
      '@appops/editor/markdown': fileURLToPath(new URL('../../packages/editor/src/markdown.ts', import.meta.url)),
      '@appops/editor': fileURLToPath(new URL('../../packages/editor/src/index.ts', import.meta.url)),
    },
  },
  test: { include: ['test/**/*.test.{ts,tsx}'] },
});
