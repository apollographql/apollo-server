import { ApolloServer, HeaderMap } from '../index.js';
import { describe, it, expect } from 'vitest';
import assert from 'assert';
import type { HTTPGraphQLResponse } from '../index.js';

describe('request AbortSignal', () => {
  // Runs a request whose signal is aborted in one of a plugin's hooks before
  // execution, or while a resolver is running, and reports which phases ran.
  async function runAbortedRequest(
    abortIn:
      | 'didResolveSource'
      | 'parsingDidStart'
      | 'didResolveOperation'
      | 'resolver',
  ) {
    const controller = new AbortController();
    let parsed = false;
    let validated = false;
    const server = new ApolloServer({
      typeDefs: 'type Query { hello: String }',
      resolvers: {
        Query: {
          async hello() {
            if (abortIn === 'resolver') {
              controller.abort();
            }
            await new Promise((resolve) => setImmediate(resolve));
            return 'world';
          },
        },
      },
      plugins: [
        {
          async requestDidStart() {
            return {
              async didResolveSource() {
                if (abortIn === 'didResolveSource') {
                  controller.abort();
                }
              },
              async parsingDidStart() {
                parsed = true;
                if (abortIn === 'parsingDidStart') {
                  controller.abort();
                }
              },
              async validationDidStart() {
                validated = true;
              },
              async didResolveOperation() {
                if (abortIn === 'didResolveOperation') {
                  controller.abort();
                }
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
          headers: new HeaderMap([['content-type', 'application/json']]),
          search: '',
          body: { query: '{ hello }' },
          signal: controller.signal,
        },
        context: async () => ({}),
      });
      assert(response.body.kind === 'complete');
      return {
        status: response.status,
        body: JSON.parse(response.body.string),
        parsed,
        validated,
      };
    } finally {
      await server.stop();
    }
  }

  it.each([
    'didResolveSource',
    'parsingDidStart',
    'didResolveOperation',
    'resolver',
  ] as const)(
    'responds with REQUEST_ABORTED when the signal is aborted in %s',
    async (abortIn) => {
      const { status, body, parsed, validated } =
        await runAbortedRequest(abortIn);
      // Each phase is skipped once the signal is aborted.
      expect(parsed).toBe(abortIn !== 'didResolveSource');
      expect(validated).toBe(
        abortIn !== 'didResolveSource' && abortIn !== 'parsingDidStart',
      );
      expect(status).toBe(500);
      expect(body.data).toBeUndefined();
      expect(body.errors).toHaveLength(1);
      expect(body.errors[0]).toMatchObject({
        message: 'The request was aborted before it finished.',
        extensions: { code: 'REQUEST_ABORTED' },
      });
    },
  );

  describe('incremental delivery', () => {
    // Reads the multipart body of an incremental response one chunk at a time,
    // aborting the request once the read after the first chunk is pending (as
    // it would be when an integration is writing the response to a socket;
    // graphql-js only propagates an abort to deferred work while a read is
    // pending).
    async function readAbortedAfterInitialPayload(
      response: HTTPGraphQLResponse,
      controller: AbortController,
    ) {
      assert(response.body.kind === 'chunked');
      const chunks: string[] = [];
      for await (const chunk of response.body.asyncIterator) {
        chunks.push(chunk);
        if (chunks.length === 1) {
          setImmediate(() => controller.abort());
        }
      }
      return chunks;
    }

    const abortedCompletion = (id: string) => ({
      hasNext: false,
      completed: [
        {
          id,
          errors: [
            {
              message: 'The request was aborted before it finished.',
              extensions: { code: 'REQUEST_ABORTED' },
            },
          ],
        },
      ],
    });

    async function run(
      server: ApolloServer,
      query: string,
    ): Promise<{ chunks: string[]; url: string }> {
      await server.start();
      const controller = new AbortController();
      try {
        const response = await server.executeHTTPGraphQLRequest({
          httpGraphQLRequest: {
            method: 'POST',
            headers: new HeaderMap([
              ['content-type', 'application/json'],
              ['accept', 'multipart/mixed; incrementalSpec=v0.2'],
            ]),
            search: '',
            body: { query },
            signal: controller.signal,
          },
          context: async () => ({}),
        });
        expect(response.status ?? 200).toBe(200);
        return {
          chunks: await readAbortedAfterInitialPayload(response, controller),
          url: '',
        };
      } finally {
        await server.stop();
      }
    }

    it('completes a pending @defer fragment with REQUEST_ABORTED', async () => {
      let resolverSawAbort!: () => void;
      const resolverAborted = new Promise<void>((resolve) => {
        resolverSawAbort = resolve;
      });
      const server = new ApolloServer({
        typeDefs: `#graphql
          directive @defer(if: Boolean, label: String) on FRAGMENT_SPREAD | INLINE_FRAGMENT
          type Query { fast: String slow: String }
        `,
        resolvers: {
          Query: {
            fast: () => 'fast',
            slow: (_source: unknown, _args: unknown, _context: unknown, info) =>
              new Promise((resolve) => {
                info.getAbortSignal()?.addEventListener('abort', () => {
                  resolverSawAbort();
                  resolve('too late');
                });
              }),
          },
        },
        includeStacktraceInErrorResponses: false,
      });
      const { chunks } = await run(server, '{ fast ... @defer { slow } }');
      // graphql-js aborts the resolvers' signal as part of winding down
      // execution, which happens after the response has ended.
      await resolverAborted;
      expect(chunks).toHaveLength(2);
      expect(chunks[0]).toContain(
        JSON.stringify({
          data: { fast: 'fast' },
          pending: [{ id: '0', path: [] }],
          hasNext: true,
        }),
      );
      expect(chunks[0].endsWith('\r\n---\r\n')).toBe(true);
      expect(chunks[1]).toContain(JSON.stringify(abortedCompletion('0')));
      // The final boundary ends the multipart body.
      expect(chunks[1].endsWith('\r\n-----\r\n')).toBe(true);
    });

    it('completes a pending @stream field with REQUEST_ABORTED and closes its source', async () => {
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
                // Like a source waiting on an external system that honors
                // the signal: produces nothing more until the abort.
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
        includeStacktraceInErrorResponses: false,
      });
      const { chunks } = await run(
        server,
        '{ items @stream(initialCount: 1) }',
      );
      expect(chunks).toHaveLength(2);
      expect(chunks[0]).toContain(
        JSON.stringify({
          data: { items: ['first'] },
          pending: [{ id: '0', path: ['items'] }],
          hasNext: true,
        }),
      );
      expect(chunks[1]).toContain(JSON.stringify(abortedCompletion('0')));
      expect(chunks[1].endsWith('\r\n-----\r\n')).toBe(true);
      await sourceCleanup;
    });
  });
});
