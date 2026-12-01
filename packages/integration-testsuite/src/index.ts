import type {
  ApolloServer,
  ApolloServerOptions,
  BaseContext,
  ContextThunk,
} from '@apollo/server';
import { defineIntegrationTestSuiteApolloServerTests } from './apolloServerTests.js';
import { defineIntegrationTestSuiteHttpServerTests } from './httpServerTests.js';
import { defineIntegrationTestSuiteHttpSpecTests } from './httpSpecTests.js';
import type { IntegrationTestFramework } from './testFramework.js';

export type {
  IntegrationTestFramework,
  MockFn,
  SpiedFn,
} from './testFramework.js';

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

export function defineIntegrationTestSuite(
  createServer: CreateServerForIntegrationTests,
  options: {
    serverIsStartedInBackground?: boolean;
    noIncrementalDelivery?: boolean;
    // Set this if your integration passes an AbortSignal on
    // HTTPGraphQLRequest that is aborted when the client disconnects.
    supportsRequestAbortSignal?: boolean;
  },
  // The parts of your test runner that the suite uses: pass `describe`, `it`,
  // `expect`, the four hooks, and `fn`/`spyOn` (`jest.fn`/`jest.spyOn` or
  // `vi.fn`/`vi.spyOn`).
  framework: IntegrationTestFramework,
) {
  framework.describe('integration tests', () => {
    defineIntegrationTestSuiteApolloServerTests(
      createServer,
      options,
      framework,
    );
    defineIntegrationTestSuiteHttpServerTests(createServer, options, framework);
    defineIntegrationTestSuiteHttpSpecTests(createServer, framework);
  });
}
