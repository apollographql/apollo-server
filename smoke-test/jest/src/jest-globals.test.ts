// The integration test suite driven by Jest, with the runner taken from the
// `@jest/globals` package.
import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { defineIntegrationTestSuite } from '@apollo/server-integration-testsuite';
import * as jestGlobals from '@jest/globals';

defineIntegrationTestSuite(
  jestGlobals,
  async function (serverOptions, testOptions) {
    const opts = testOptions ? { context: testOptions.context } : undefined;
    const server = new ApolloServer(serverOptions);
    const { url } = await startStandaloneServer(server, {
      ...opts,
      listen: { port: 0 },
    });
    return { server, url };
  },
);
