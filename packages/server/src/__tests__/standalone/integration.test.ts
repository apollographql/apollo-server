import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { defineIntegrationTestSuite } from '@apollo/server-integration-testsuite';
import * as vitest from 'vitest';

defineIntegrationTestSuite(vitest, async function (serverOptions, testOptions) {
  const opts = testOptions ? { context: testOptions.context } : undefined;
  const server = new ApolloServer(serverOptions);
  const { url } = await startStandaloneServer(server, {
    ...opts,
    // Bind the IPv4 loopback address explicitly rather than every address. On
    // macOS, a wildcard bind on an ephemeral port succeeds even if another
    // process is already listening on that port at 127.0.0.1, and requests to
    // `localhost` then reach that process instead of this server, which made
    // random tests in this file fail about every third run.
    listen: { port: 0, host: '127.0.0.1' },
  });

  return {
    server,
    url,
  };
});
