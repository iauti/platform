import { defineConfig } from 'tsdown';

// Two entries: the editor ('use client', kept from the source) and the server-safe viewer.
export default defineConfig({
  entry: { index: 'src/index.ts', markdown: 'src/markdown.ts' },
  format: ['esm'],
  dts: true,
  external: [/^react/, /^@tiptap\//, /^@iauti\//],
});
