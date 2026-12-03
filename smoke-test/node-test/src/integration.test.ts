// The integration test suite driven by Node's built-in test runner.
import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import {
  defineIntegrationTestSuite,
  NodeTestRunner,
} from '@apollo/server-integration-testsuite';

defineIntegrationTestSuite(
  new NodeTestRunner(),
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
