import type { CacheHint } from '@apollo/cache-control-types';
import type { GraphQLSchema } from 'graphql';
import { ApolloServer } from '../../../index.js';
import {
  ApolloServerPluginCacheControl,
  type ApolloServerPluginCacheControlOptions,
} from '../../../plugin/cacheControl/index.js';
import { expect } from 'vitest';
import { mockLogger } from '../../mockLogger.js';

export async function collectCacheControlHintsAndPolicyIfCacheable(
  schema: GraphQLSchema,
  source: string,
  options: ApolloServerPluginCacheControlOptions = {},
): Promise<{
  hints: Map<string, CacheHint>;
  policyIfCacheable: Required<CacheHint> | null;
}> {
  const cacheHints = new Map<string, CacheHint>();
  // The plugin's `__testing__cacheHints` assertions throw from its
  // willResolveField end hook, which the server logs rather than
  // propagates; check the log so that they still fail the test.
  const logger = mockLogger();
  const server = new ApolloServer({
    schema,
    logger,
    plugins: [
      ApolloServerPluginCacheControl({
        ...options,
        __testing__cacheHints: cacheHints,
      }),
      {
        async requestDidStart() {
          return {
            async willSendResponse({ response, overallCachePolicy }) {
              if (!('singleResult' in response.body)) {
                throw Error('expected single result');
              }

              if (!response.body.singleResult.extensions) {
                response.body.singleResult.extensions = {};
              }
              response.body.singleResult.extensions.__policyIfCacheable__ =
                overallCachePolicy.policyIfCacheable();
            },
          };
        },
      },
    ],
  });
  await server.start();
  const response = await server.executeOperation({ query: source });
  await server.stop();

  if (!('singleResult' in response.body)) {
    throw new Error('expected single result');
  }

  expect(response.body.singleResult.errors).toBeUndefined();
  expect(logger.error).not.toHaveBeenCalled();

  return {
    hints: cacheHints,
    policyIfCacheable: response.body.singleResult.extensions!
      .__policyIfCacheable__ as any,
  };
}

export async function collectCacheControlHints(
  ...args: Parameters<typeof collectCacheControlHintsAndPolicyIfCacheable>
): Promise<Map<string, CacheHint>> {
  return (await collectCacheControlHintsAndPolicyIfCacheable(...args)).hints;
}
