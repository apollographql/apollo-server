import type {
  ApolloServer,
  ApolloServerOptions,
  BaseContext,
  ContextThunk,
} from '@apollo/server';
import { defineIntegrationTestSuiteApolloServerTests } from './apolloServerTests.js';
import { defineIntegrationTestSuiteHttpServerTests } from './httpServerTests.js';
import { defineIntegrationTestSuiteHttpSpecTests } from './httpSpecTests.js';
import type { IntegrationTestRunner } from './runner.js';

export { NodeTestRunner, type IntegrationTestRunner } from './runner.js';

export interface CreateServerForIntegrationTestsResult {
  server: ApolloServer<BaseContext>;
  url: string;
  extraCleanup?: () => Promise<void>;
}

export interface CreateServerForIntegrationTestsOptions {
  context?: ContextThunk;
}

export type CreateServerForIntegrationTests = (
  config: ApolloServerOptions<BaseContext>,
  options?: CreateServerForIntegrationTestsOptions,
) => Promise<CreateServerForIntegrationTestsResult>;

export interface IntegrationTestSuiteOptions {
  // Serverless integrations tell us that they start in the background, which
  // affects some tests.
  serverIsStartedInBackground?: boolean;
  // Integrations that don't implement streaming responses can skip the
  // incremental delivery tests.
  noIncrementalDelivery?: boolean;
}

/**
 * Define the integration test suite on a test runner: pass the runner's own
 * `describe`, `it` and hooks (the `@jest/globals` or `vitest` module itself
 * will do, or `new NodeTestRunner()` for `node --test`), then the function that
 * starts a server with your integration.
 */
export function defineIntegrationTestSuite(
  runner: IntegrationTestRunner,
  createServer: CreateServerForIntegrationTests,
  options: IntegrationTestSuiteOptions = {},
): void {
  // The suite's expectations assume Apollo Server's test-environment defaults
  // (no stack traces in error responses, no termination-signal handlers),
  // which Apollo Server otherwise takes from NODE_ENV. Ask for them per server
  // rather than depending on the test runner's environment; a test that sets
  // nodeEnv itself still wins.
  const createTestServer: CreateServerForIntegrationTests = (config, opts) =>
    createServer({ nodeEnv: 'test', ...config }, opts);
  defineIntegrationTestSuiteApolloServerTests(
    runner,
    createTestServer,
    options,
  );
  defineIntegrationTestSuiteHttpServerTests(runner, createTestServer, options);
  defineIntegrationTestSuiteHttpSpecTests(runner, createTestServer);
}
