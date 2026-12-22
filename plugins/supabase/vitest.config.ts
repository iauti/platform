import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
// Test against the workspace sources of @iauti/platform, not its built output.
export default defineConfig({
  resolve: {
    alias: { '@iauti/platform': fileURLToPath(new URL('../../sdks/js-core/src/index.ts', import.meta.url)) },
  },
});
