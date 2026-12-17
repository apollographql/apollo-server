import { ApolloServer, HeaderMap } from '../index.js';
import { describe, it, expect } from 'vitest';
import assert from 'assert';

describe('incremental delivery inside a batched HTTP request', () => {
  it('is rejected with a 400 and closes @stream sources', async () => {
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
          async *items(
            _source: unknown,
            _args: unknown,
            _context: unknown,
            info,
          ) {
            try {
              yield 'first';
              yield 'second';
              // Like a source waiting on an external system that honors the
              // signal: produces nothing more until execution is wound down,
              // which is when graphql-js aborts the signal.
              await new Promise<void>((resolve) => {
                info.getAbortSignal()?.addEventListener('abort', () => {
                  resolve();
                });
              });
            } finally {
              sourceCleanedUp();
            }
          },
        },
      },
      allowBatchedHttpRequests: true,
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
          body: [{ query: '{ items @stream(initialCount: 1) }' }],
        },
        context: async () => ({}),
      });
      expect(response.status).toBe(400);
      assert(response.body.kind === 'complete');
      expect(JSON.parse(response.body.string)).toMatchObject({
        errors: [
          {
            message:
              'Incremental delivery is not implemented for batch requests',
            extensions: { code: 'BAD_REQUEST' },
          },
        ],
      });
      // The operation already executed and its source is waiting inside its
      // `try`; rejecting the response must close the results so that
      // graphql-js winds the source down and its cleanup runs.
      await sourceCleanup;
    } finally {
      await server.stop();
    }
  });
});
