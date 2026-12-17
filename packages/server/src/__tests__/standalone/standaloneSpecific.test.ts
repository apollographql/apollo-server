import { describe, expect, it } from 'vitest';
import { encode } from 'iconv-lite';
import { ApolloServer } from '../../index.js';
import { startStandaloneServer } from '../../standalone/index.js';

describe('Typings: TContext inference', () => {
  it('correctly infers BaseContext when no `context` function is provided', async () => {
    const server = new ApolloServer({
      typeDefs: `type Query { foo: String}`,
    });

    // HTTPApolloServer<BaseContext>
    await startStandaloneServer(server, {
      listen: { port: 0, host: '127.0.0.1' },
    });
    await server.stop();
  });

  // `context` function can provide a superset of the `TContext` inferred by or
  // provided to the ApolloServer instance
  it('infers BaseContext when no TContext is provided to ApolloServer, even if a `context` function is provided', async () => {
    const server = new ApolloServer({
      typeDefs: `type Query { foo: String}`,
    });

    // HTTPApolloServer<BaseContext>
    await startStandaloneServer(server, {
      async context() {
        return { foo: 'bar' };
      },
      listen: { port: 0, host: '127.0.0.1' },
    });
    await server.stop();
  });

  it('correctly infers `MyContext` when generic and `context` function are both provided', async () => {
    interface MyContext {
      foo: string;
    }

    const server = new ApolloServer<MyContext>({
      typeDefs: `type Query { foo: String}`,
      resolvers: {
        Query: {
          foo: (_, __, context) => {
            return context.foo;
          },
        },
      },
    });

    // HTTPApolloServer<MyContext>
    await startStandaloneServer(server, {
      async context() {
        return { foo: 'bar' };
      },
      listen: { port: 0, host: '127.0.0.1' },
    });
    await server.stop();
  });

  it('errors when `MyContext` is provided without a `context` function', async () => {
    interface MyContext {
      foo: string;
    }

    const server = new ApolloServer<MyContext>({
      typeDefs: `type Query { foo: String}`,
      resolvers: {
        Query: {
          foo: (_, __, context) => {
            return context.foo;
          },
        },
      },
    });

    // @ts-expect-error
    await startStandaloneServer(server, {
      listen: { port: 0, host: '127.0.0.1' },
    });
    await server.stop();
  });

  it('errors when `MyContext` is provided without a compatible `context` function', async () => {
    interface MyContext {
      foo: string;
    }

    const server = new ApolloServer<MyContext>({
      typeDefs: `type Query { foo: String}`,
      resolvers: {
        Query: {
          foo: (_, __, context) => {
            return context.foo;
          },
        },
      },
    });

    // @ts-expect-error
    await startStandaloneServer(server, {
      async context() {
        return { notFoo: 'oops' };
      },
      listen: { port: 0, host: '127.0.0.1' },
    });
    await server.stop();
  });
});

describe('Configuration', () => {
  // The integration testsuite tolerates integrations without a request
  // AbortSignal; this checks that ours actually provides one.
  it('aborts execution when the client disconnects', async () => {
    let resolverStarted!: () => void;
    const started = new Promise<void>((resolve) => (resolverStarted = resolve));
    let sawAbort!: (saw: boolean) => void;
    const abortSeen = new Promise<boolean>((resolve) => (sawAbort = resolve));
    const server = new ApolloServer({
      typeDefs: 'type Query { hang: String }',
      resolvers: {
        Query: {
          hang(_source: unknown, _args: unknown, _context: unknown, info) {
            resolverStarted();
            return new Promise<string>((resolve) => {
              const timer = setTimeout(() => {
                sawAbort(false);
                resolve('no abort');
              }, 2000);
              info.getAbortSignal()?.addEventListener('abort', () => {
                clearTimeout(timer);
                sawAbort(true);
                resolve('aborted');
              });
            });
          },
        },
      },
    });
    const { url } = await startStandaloneServer(server, {
      listen: { port: 0, host: '127.0.0.1' },
    });
    try {
      const controller = new AbortController();
      const fetchPromise = fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: '{ hang }' }),
        signal: controller.signal,
      });
      await started;
      controller.abort();
      await expect(fetchPromise).rejects.toThrow(/abort/i);
      expect(await abortSeen).toBe(true);
    } finally {
      await server.stop();
    }
  });

  it('allows > 100KiB bodies to be sent (body-parser default)', async () => {
    const server = new ApolloServer({
      typeDefs: `type Query { hello: String }`,
      resolvers: {
        Query: {
          hello: () => 'hello world!',
        },
      },
    });

    const { url } = await startStandaloneServer(server, {
      listen: { port: 0, host: '127.0.0.1' },
    });

    const excessivelyLargeBody = JSON.stringify({
      query: `{hello}`,
      variables: { foo: 'a'.repeat(102400) },
    });

    // 100kib limit = 102400 bytes
    expect(Buffer.byteLength(excessivelyLargeBody)).toBeGreaterThan(102400);

    const result = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: excessivelyLargeBody,
    });
    const body = await result.json();
    if (typeof body !== 'object' || !body) {
      throw Error(`body has wrong type ${typeof body}`);
    }
    if (!('data' in body)) {
      throw Error('body lacks data');
    }

    const { data } = body;
    expect(data).toEqual({ hello: 'hello world!' });

    await server.stop();
  });

  it.each<{ encoding: string; charset: string | null }>([
    { encoding: 'utf-8', charset: null },
    { encoding: 'utf-8', charset: 'UTF-8' },
    { encoding: 'utf-8', charset: 'utf-8' },
    { encoding: 'utf-16', charset: 'utf-16' },
    { encoding: 'utf-16le', charset: 'utf-16le' },
    { encoding: 'utf-16be', charset: 'utf-16be' },
    { encoding: 'utf-32', charset: 'utf-32' },
    { encoding: 'utf-32le', charset: 'utf-32le' },
    { encoding: 'utf-32be', charset: 'utf-32be' },
  ])(
    'allows $encoding in request body (passed in header: $charset)',
    async ({ encoding, charset }) => {
      const server = new ApolloServer({
        typeDefs: `type Query { hello(name: String!): String! }`,
        resolvers: {
          Query: {
            hello: (_, { name }) => `hello ${name}!`,
          },
        },
      });
      const { url } = await startStandaloneServer(server, {
        listen: { port: 0, host: '127.0.0.1' },
      });
      const result = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': `application/json${charset ? `;charset=${charset}` : ''}`,
        },
        body: encode(
          JSON.stringify({
            query: `query($name: String!){hello(name: $name)}`,
            variables: { name: '👻' },
          }),
          encoding,
        ),
      });

      expect(result.ok).toBe(true);
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual({
        data: { hello: 'hello 👻!' },
      });

      await server.stop();
    },
  );

  it.each<{
    encoding: string;
    charset: string | null;
    status: number;
    expectedError: RegExp;
  }>([
    // exotic encodings
    {
      encoding: 'win1251',
      charset: 'win1251',
      status: 415,
      expectedError:
        /UnsupportedMediaTypeError: unsupported charset &quot;WIN1251&quot;/,
    },
    {
      encoding: 'iso-8859-1',
      charset: 'iso-8859-1',
      status: 415,
      expectedError:
        /UnsupportedMediaTypeError: unsupported charset &quot;ISO-8859-1&quot;/,
    },
    {
      encoding: 'windows936',
      charset: 'windows936',
      status: 415,
      expectedError:
        /UnsupportedMediaTypeError: unsupported charset &quot;WINDOWS936&quot;/,
    },
    {
      encoding: 'utf-7',
      charset: 'utf-7',
      status: 415,
      expectedError:
        /UnsupportedMediaTypeError: unsupported charset &quot;UTF-7&quot;/,
    },
    {
      encoding: 'utf-7-imap',
      charset: 'utf-7-imap',
      status: 415,
      expectedError:
        /UnsupportedMediaTypeError: unsupported charset &quot;UTF-7-IMAP&quot;/,
    },
    // sending one encoding but declaring another
    {
      encoding: 'utf-7',
      charset: 'utf-8',
      status: 400,
      expectedError: /SyntaxError: Unexpected token .* is not valid JSON/,
    },
  ])(
    'fails with $status for $encoding in request body (passed in header: $charset)',
    async ({ encoding, charset, expectedError, status }) => {
      const server = new ApolloServer({
        typeDefs: `type Query { hello(name: String!): String! }`,
        resolvers: {
          Query: {
            hello: (_, { name }) => `hello ${name}!`,
          },
        },
      });
      const { url } = await startStandaloneServer(server, {
        listen: { port: 0, host: '127.0.0.1' },
      });
      const result = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': `application/json${charset ? `;charset=${charset}` : ''}`,
        },
        body: encode(
          JSON.stringify({
            query: `query($name: String!){hello(name: $name)}`,
            variables: { name: '👻' },
          }),
          encoding,
        ),
      });

      expect(result.ok).toBe(false);
      expect(result.status).toBe(status);
      expect(await result.text()).toMatch(expectedError);

      await server.stop();
    },
  );
});
