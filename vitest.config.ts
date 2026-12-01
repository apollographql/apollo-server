import { defineConfig } from 'vitest/config';

// Resolve package exports with the conditions Node uses (Vite adds `import`,
// `require`, and `default` itself depending on how a module is loaded), so that
// a package imported by a test file and the same package imported by an
// externalized dependency resolve to the same file. Vite's defaults add a
// `development` condition, which gave us two copies of graphql and its "another
// module or realm" error; listing `import` explicitly made CommonJS `require`
// calls inside dependencies resolve to ESM entry points.
const nodeConditions = ['node', 'module-sync'];

export default defineConfig({
  resolve: { conditions: nodeConditions },
  ssr: {
    resolve: {
      conditions: nodeConditions,
      externalConditions: nodeConditions,
    },
  },
  test: {
    include: ['packages/*/src/**/__tests__/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    clearMocks: true,
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**'],
      exclude: ['**/__tests__/**', '**/dist/**'],
    },
  },
});
