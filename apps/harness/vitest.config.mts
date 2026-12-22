import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The catalogue and the client builder are plain TypeScript: tests run them against the SDK
// sources with memoryPlatform, no React Native.
export default defineConfig({
  resolve: {
    alias: {
      '@iauti/platform': fileURLToPath(new URL('../../sdks/js-core/src/index.ts', import.meta.url)),
    },
  },
});
