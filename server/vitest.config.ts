import { defineConfig } from 'vitest/config';

// Each file boots its own PGlite and runs every migration (a few seconds).
export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000 } });
