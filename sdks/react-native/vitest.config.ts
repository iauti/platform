import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: {
    alias: {
      '@iauti/platform': fileURLToPath(new URL('../js-core/src/index.ts', import.meta.url)),
      'react-native': fileURLToPath(new URL('./test/react-native.mock.ts', import.meta.url)),
    },
  },
});
