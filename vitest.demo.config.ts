import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  test: {
    environment: 'node',
    environmentMatchGlobs: [['**/*.test.tsx', 'jsdom']],
    include: [
      'convex/__tests__/**/*.test.ts',
      'src/demo/__tests__/**/*.test.ts',
      'src/demo/__tests__/**/*.test.tsx',
      'scripts/__tests__/demo-*.test.ts',
    ],
  },
});
