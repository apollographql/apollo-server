import { ApolloServer, HeaderMap } from '../index.js';
import { describe, it, expect } from 'vitest';
import assert from 'assert';

describe('plugin hooks on subsequent incremental payloads', () => {
  it('closes @stream sources when willSendSubsequentPayload throws', async () => {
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
      plugins: [
        {
          async requestDidStart() {
            return {
              async willSendSubsequentPayload() {
                throw new Error('hook failed');
              },
            };
          },
        },
      ],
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
      expect(response.status ?? 200).toBe(200);
      const body = response.body;
      assert(body.kind === 'chunked');
      const chunks: string[] = [];
      // The initial payload is written before the hook runs; the hook's error
      // then ends the body mid-stream, the way an integration would see it.
      await expect(
        (async () => {
          for await (const chunk of body.asyncIterator) {
            chunks.push(chunk);
          }
        })(),
      ).rejects.toThrow('hook failed');
      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toContain(
        JSON.stringify({
          data: { items: ['first'] },
          pending: [{ id: '0', path: ['items'] }],
          hasNext: true,
        }),
      );
      // The source is still waiting inside its `try`; the failed read must
      // close the results so that graphql-js winds the source down and its
      // cleanup runs.
      await sourceCleanup;
    } finally {
      await server.stop();
    }
  });
});
