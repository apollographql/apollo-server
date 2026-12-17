import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Resolve package exports with the conditions Node uses (Vite adds `import`,
// `require`, and `default` itself depending on how a module is loaded), so that
// a package imported by a test file and the same package imported by an
// externalized dependency resolve to the same file. Vite's defaults add a
// `development` condition, which gave us two copies of graphql and its "another
// module or realm" error; listing `import` explicitly made CommonJS `require`
// calls inside dependencies resolve to ESM entry points.
const nodeConditions = ['node', 'module-sync'];

const packagesDir = path.resolve(import.meta.dirname, 'packages');

export default defineConfig({
  resolve: {
    conditions: nodeConditions,
    // Tests that import our packages by name (`@apollo/server/plugin/...`)
    // would otherwise load the compiled dist output, which Vitest treats as an
    // external dependency: it runs natively and its coverage is lost. Point
    // those imports at the TypeScript sources instead, as relative imports in
    // the tests already do, so coverage is attributed to src/.
    alias: [
      {
        find: /^@apollo\/server$/,
        replacement: path.join(packagesDir, 'server', 'src', 'index.ts'),
      },
      {
        find: /^@apollo\/server\/(.+)$/,
        replacement: path.join(packagesDir, 'server', 'src', '$1', 'index.ts'),
      },
      {
        find: /^@apollo\/cache-control-types$/,
        replacement: path.join(
          packagesDir,
          'cache-control-types',
          'src',
          'index.ts',
        ),
      },
      // Same for the integration test suite, so that running Vitest directly
      // (or in watch mode) tests the suite's current sources rather than
      // whatever `npm run compile` last wrote to its dist/.
      {
        find: /^@apollo\/server-integration-testsuite$/,
        replacement: path.join(
          packagesDir,
          'integration-testsuite',
          'src',
          'index.ts',
        ),
      },
    ],
  },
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
    // `startStandaloneServer` reads request targets with Node's legacy
    // `url.parse()`. Node 24 and later print its deprecation warning (DEP0169)
    // once per process, but only when the caller is outside node_modules, so
    // installed copies of the package never trigger it; our tests do, because
    // Vitest runs the TypeScript sources. Hide that one warning in the test
    // workers. Anything else Node warns about still shows.
    // (We found that the suggested replacement `new URL()` has slightly different
    // semantics, like throwing when the argument starts with two slashes. Even Express
    // still uses `url.parse` for some URLs (via the `parseurl` npm module); until
    // Express fixes this deprecation, we don't feel like Apollo Server needs to.)
    execArgv: ['--disable-warning=DEP0169'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: [
        '**/__tests__/**',
        '**/dist/**',
        // The integration test suite is test code, not product code.
        'packages/integration-testsuite/**',
        // Generated from reports.proto; nothing of ours to cover.
        'packages/usage-reporting-protobuf/**',
      ],
    },
  },
});
