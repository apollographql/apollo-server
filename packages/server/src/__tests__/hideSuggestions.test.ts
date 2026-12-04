import { ApolloServer, HeaderMap } from '../index.js';
import { describe, it, expect } from 'vitest';
import assert from 'assert';
import { buildSchema, printSchema } from 'graphql';
import type { GatewayInterface } from '@apollo/server-gateway-interface';

describe('validationOptions.hideSuggestions', () => {
  const typeDefs = `#graphql
    enum Color {
      RED
      GREEN
    }
    input UserFilter {
      name: String
    }
    type Query {
      hello: String
      color(c: Color): String
      users(filter: UserFilter): String
    }
  `;

  // A gateway whose executor never runs anything interesting: the errors we
  // check for here are all produced before execution.
  function stubGateway(): GatewayInterface {
    const schema = buildSchema(typeDefs);
    return {
      async load() {
        return { executor: async () => ({ data: { hello: 'asdf' } }) };
      },
      onSchemaLoadOrUpdate(callback) {
        callback({ apiSchema: schema, coreSupergraphSdl: printSchema(schema) });
        return () => {};
      },
      async stop() {},
    };
  }

  async function firstErrorMessage({
    hide,
    query,
    variables,
    gateway = false,
  }: {
    hide: boolean;
    query: string;
    variables?: Record<string, unknown>;
    gateway?: boolean;
  }) {
    const server = new ApolloServer({
      ...(gateway
        ? { gateway: stubGateway() }
        : {
            typeDefs,
            resolvers: {
              Query: {
                hello() {
                  return 'asdf';
                },
              },
            },
          }),
      validationOptions: { hideSuggestions: hide },
    });

    await server.start();

    try {
      const response = await server.executeHTTPGraphQLRequest({
        httpGraphQLRequest: {
          method: 'POST',
          headers: new HeaderMap([['apollo-require-preflight', 't']]),
          search: '',
          body: variables ? { query, variables } : { query },
        },
        context: async () => ({}),
      });
      assert(response.body.kind === 'complete');
      return JSON.parse(response.body.string).errors[0].message as string;
    } finally {
      await server.stop();
    }
  }

  describe('validation errors', () => {
    const query = '{ help }';
    it('includes suggestions by default', async () => {
      expect(await firstErrorMessage({ hide: false, query })).toBe(
        'Cannot query field "help" on type "Query". Did you mean "hello"?',
      );
    });
    it('hides suggestions', async () => {
      expect(await firstErrorMessage({ hide: true, query })).toBe(
        'Cannot query field "help" on type "Query".',
      );
    });

    const enumQuery = '{ color(c: RAD) }';
    it('includes enum value suggestions by default', async () => {
      expect(await firstErrorMessage({ hide: false, query: enumQuery })).toBe(
        'Value "RAD" does not exist in "Color" enum. Did you mean the enum value "RED"?',
      );
    });
    it('hides enum value suggestions', async () => {
      expect(await firstErrorMessage({ hide: true, query: enumQuery })).toBe(
        'Value "RAD" does not exist in "Color" enum.',
      );
    });
  });

  // See https://github.com/apollographql/apollo-server/issues/8086
  describe('variable coercion errors', () => {
    const query = 'query ($f: UserFilter) { users(filter: $f) }';
    const variables = { f: { nam: 'Bob' } };
    it('includes suggestions by default', async () => {
      expect(await firstErrorMessage({ hide: false, query, variables })).toBe(
        'Variable "$f" has invalid value: Expected value of type "UserFilter" not to include unknown field "nam". Did you mean "name"? Found: { nam: "Bob" }.',
      );
    });
    it('hides suggestions', async () => {
      expect(await firstErrorMessage({ hide: true, query, variables })).toBe(
        'Variable "$f" has invalid value: Expected value of type "UserFilter" not to include unknown field "nam", found: { nam: "Bob" }.',
      );
    });

    const enumQuery = 'query ($c: Color) { color(c: $c) }';
    const enumVariables = { c: 'RAD' };
    it('includes enum value suggestions by default', async () => {
      expect(
        await firstErrorMessage({
          hide: false,
          query: enumQuery,
          variables: enumVariables,
        }),
      ).toBe(
        'Variable "$c" has invalid value: Value "RAD" does not exist in "Color" enum. Did you mean the enum value "RED"?',
      );
    });
    it('hides enum value suggestions', async () => {
      expect(
        await firstErrorMessage({
          hide: true,
          query: enumQuery,
          variables: enumVariables,
        }),
      ).toBe(
        'Variable "$c" has invalid value: Value "RAD" does not exist in "Color" enum.',
      );
    });
  });

  // Validation and variable coercion both happen in Apollo Server before the
  // gateway's executor is called, so the option applies there too.
  describe('with a gateway executor', () => {
    it('hides suggestions in validation errors', async () => {
      expect(
        await firstErrorMessage({
          hide: true,
          query: '{ help }',
          gateway: true,
        }),
      ).toBe('Cannot query field "help" on type "Query".');
    });
    it('hides suggestions in variable coercion errors', async () => {
      expect(
        await firstErrorMessage({
          hide: true,
          query: 'query ($c: Color) { color(c: $c) }',
          variables: { c: 'RAD' },
          gateway: true,
        }),
      ).toBe(
        'Variable "$c" has invalid value: Value "RAD" does not exist in "Color" enum.',
      );
    });
  });
});
