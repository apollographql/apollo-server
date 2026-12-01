import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { defineIntegrationTestSuite } from '@apollo/server-integration-testsuite';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

defineIntegrationTestSuite(
  async function (serverOptions, testOptions) {
    const opts = testOptions ? { context: testOptions.context } : undefined;
    const server = new ApolloServer(serverOptions);
    const { url } = await startStandaloneServer(server, {
      ...opts,
      listen: { port: 0 },
    });

    return {
      server,
      url,
    };
  },
  { supportsRequestAbortSignal: true },
  {
    describe,
    it,
    expect,
    beforeAll,
    afterAll,
    beforeEach,
    afterEach,
    fn: vi.fn,
    spyOn: vi.spyOn,
  },
);
