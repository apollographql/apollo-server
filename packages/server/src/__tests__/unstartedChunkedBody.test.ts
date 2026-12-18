import { ApolloServer, HeaderMap } from '../index.js';
import { describe, it, expect } from 'vitest';
import assert from 'assert';

describe('chunked response bodies', () => {
  it('closes @stream sources when return() is called before the body is read', async () => {
    // What an integration that can't stream is told to do with a chunked body:
    // call return() on it, then respond with its own error.
    let sourceCleanedUp!: () => void;
    const sourceCleanup = new Promise<void>((resolve) => {
      sourceCleanedUp = resolve;
    });
    const server = new ApolloServer({
      typeDefs: `#graphql
        directive @stream(if: Boolean! = true, label: String, initialCount: Int! = 0) on FIELD
        type Query { items: [String] }
      `,
      resolvers: {
        Query: {
          async *items() {
            try {
              yield 'first';
              yield 'second';
            } finally {
              sourceCleanedUp();
            }
          },
        },
      },
    });
    await server.start();
    try {
      const response = await server.executeHTTPGraphQLRequest({
        httpGraphQLRequest: {
          method: 'POST',
          headers: new HeaderMap([
            ['content-type', 'application/json'],
            ['accept', 'multipart/mixed; incrementalSpec=v0.2'],
          ]),
          search: '',
          body: { query: '{ items @stream(initialCount: 1) }' },
        },
        context: async () => ({}),
      });
      const body = response.body;
      assert(body.kind === 'chunked');
      assert(body.asyncIterator.return);
      await body.asyncIterator.return();
      await sourceCleanup;
      // The iterator is finished; reading from it now yields nothing.
      expect(await body.asyncIterator.next()).toEqual({
        done: true,
        value: undefined,
      });
    } finally {
      await server.stop();
    }
  });
});
