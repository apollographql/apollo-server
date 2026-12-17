import {
  ApolloServer,
  type ApolloServerOptionsWithTypeDefs,
  type BaseContext,
  type HTTPGraphQLRequest,
  HeaderMap,
} from '@apollo/server';
import { ApolloServerPluginSubscriptionCallback } from '@apollo/server/plugin/subscriptionCallback';
import { type Logger } from '@apollo/utils.logger';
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
import assert from 'assert';
import { PubSub } from 'graphql-subscriptions';
import nock from 'nock';
import { nockAfterEach, nockBeforeEach } from '../../nockAssertions.js';

describe('SubscriptionCallbackPlugin', () => {
  let logger: Logger & { orderOfOperations: string[] };
  beforeEach(() => {
    logger = orderOfOperationsLogger();
    nockBeforeEach();
  });

  afterEach(nockAfterEach);

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  function buildHTTPGraphQLRequest(options: Partial<HTTPGraphQLRequest>) {
    return {
      httpGraphQLRequest: {
        method: 'POST',
        search: '',
        body: '',
        headers: new HeaderMap([
          ['accept', 'application/json;callbackSpec=1.0'],
          ['content-type', 'application/json'],
        ]),
        ...options,
      },
      context: async () => ({}),
    };
  }

  it('simple happy path', async () => {
    const server = await startSubscriptionServer({ logger });

    // Mock the initial check response from the router.
    mockRouterCheckResponse();

    // Start the subscription; this triggers the initial check request and
    // starts the heartbeat interval. This simulates an incoming subscription
    // request from the router.
    const result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              count
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
            },
          },
        },
      }),
    );

    expect(result.status).toEqual(200);

    // Mock the heartbeat response from the router. We'll trigger it once below
    // after the subscription is initialized to make sure it works.
    const firstHeartbeat = mockRouterCheckResponse();
    // Advance timers to trigger the heartbeat once. This consumes the one
    // heartbeat mock from above.
    vi.advanceTimersByTime(5000);
    await firstHeartbeat;

    // Next we'll trigger some subscription events. In advance, we'll mock the 2
    // router responses.
    const updates = Promise.all([
      mockRouterNextResponse({ payload: { count: 1 } }),
      mockRouterNextResponse({
        payload: { count: 2 },
      }),
    ]);

    // Trigger a couple updates. These send `next` requests to the router.
    logger.debug('TESTING: Triggering first update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    logger.debug('TESTING: Triggering second update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );
    await updates;

    // When we shutdown the server, we'll stop listening for subscription
    // updates, await unresolved requests, and send a `complete` request to the
    // router for each active subscription.
    const completeRequest = mockRouterCompleteResponse();

    await server.stop();
    await completeRequest;

    // The heartbeat should be cleaned up at this point. There is no second
    // heartbeat mock, so if it ticks again it'll throw an error.
    vi.advanceTimersByTime(5000);

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
      [
        "SubscriptionCallback[1234-cats]: Received new subscription request",
        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
        "SubscriptionManager[1234-cats]: \`check\` request successful",
        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
        "TESTING: Triggering first update",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "TESTING: Triggering second update",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
        "SubscriptionManager[1234-cats]: \`complete\` request successful",
        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
        "SubscriptionManager[1234-cats]: Subscription completed without errors",
        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
      ]
    `);
  });

  it('simple happy path without heartbeat', async () => {
    const server = await startSubscriptionServer({ logger });

    // Mock the initial check response from the router.
    mockRouterCheckResponse();

    // Start the subscription; this triggers the initial check request and
    // starts the heartbeat interval. This simulates an incoming subscription
    // request from the router.
    const result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              count
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
              heartbeatIntervalMs: 0,
            },
          },
        },
      }),
    );

    expect(result.status).toEqual(200);

    // Advance timers to check heartbeat has been disabled.
    vi.advanceTimersByTime(5000);

    // Next we'll trigger some subscription events. In advance, we'll mock the 2
    // router responses.
    const updates = Promise.all([
      mockRouterNextResponse({ payload: { count: 1 } }),
      mockRouterNextResponse({
        payload: { count: 2 },
      }),
    ]);

    // Trigger a couple updates. These send `next` requests to the router.
    logger.debug('TESTING: Triggering first update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    logger.debug('TESTING: Triggering second update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );
    await updates;

    // When we shutdown the server, we'll stop listening for subscription
    // updates, await unresolved requests, and send a `complete` request to the
    // router for each active subscription.
    const completeRequest = mockRouterCompleteResponse();

    await server.stop();
    await completeRequest;

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
      [
        "SubscriptionCallback[1234-cats]: Received new subscription request",
        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
        "SubscriptionManager[1234-cats]: \`check\` request successful",
        "SubscriptionManager[1234-cats]: Heartbeat disabled for http://mock-router-url.com",
        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
        "TESTING: Triggering first update",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "TESTING: Triggering second update",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
        "SubscriptionManager[1234-cats]: \`complete\` request successful",
        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
        "SubscriptionManager[1234-cats]: Subscription completed without errors",
        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
      ]
    `);
  });

  it('simple happy path with deprecated field names in snake_case', async () => {
    const server = await startSubscriptionServer({ logger });

    // Mock the initial check response from the router.
    mockRouterCheckResponse();

    // Start the subscription; this triggers the initial check request and
    // starts the heartbeat interval. This simulates an incoming subscription
    // request from the router.
    const result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
          subscription {
            count
          }
        `,
          extensions: {
            subscription: {
              callback_url: 'http://mock-router-url.com',
              subscription_id: '1234-cats',
              verifier: 'my-verifier-token',
            },
          },
        },
      }),
    );

    expect(result.status).toEqual(200);

    // Mock the heartbeat response from the router. We'll trigger it once below
    // after the subscription is initialized to make sure it works.
    const firstHeartbeat = mockRouterCheckResponse();
    // Advance timers to trigger the heartbeat once. This consumes the one
    // heartbeat mock from above.
    vi.advanceTimersByTime(5000);
    await firstHeartbeat;

    // Next we'll trigger some subscription events. In advance, we'll mock the 2
    // router responses.
    const updates = Promise.all([
      mockRouterNextResponse({ payload: { count: 1 } }),
      mockRouterNextResponse({
        payload: { count: 2 },
      }),
    ]);

    // Trigger a couple updates. These send `next` requests to the router.
    logger.debug('TESTING: Triggering first update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    logger.debug('TESTING: Triggering second update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );
    await updates;

    // When we shutdown the server, we'll stop listening for subscription
    // updates, await unresolved requests, and send a `complete` request to the
    // router for each active subscription.
    const completeRequest = mockRouterCompleteResponse();

    await server.stop();
    await completeRequest;

    // The heartbeat should be cleaned up at this point. There is no second
    // heartbeat mock, so if it ticks again it'll throw an error.
    vi.advanceTimersByTime(5000);

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
      [
        "SubscriptionCallback[1234-cats]: Received new subscription request",
        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
        "SubscriptionManager[1234-cats]: \`check\` request successful",
        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
        "TESTING: Triggering first update",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "TESTING: Triggering second update",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
        "SubscriptionManager[1234-cats]: \`complete\` request successful",
        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
        "SubscriptionManager[1234-cats]: Subscription completed without errors",
        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
      ]
    `);
  });

  it('simple happy path with custom heartbeat interval', async () => {
    const server = await startSubscriptionServer({ logger });

    // Mock the initial check response from the router.
    mockRouterCheckResponse();

    // Start the subscription; this triggers the initial check request and
    // starts the heartbeat interval. This simulates an incoming subscription
    // request from the router.
    const result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              count
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
              heartbeatIntervalMs: 2000,
            },
          },
        },
      }),
    );

    expect(result.status).toEqual(200);

    // Mock the heartbeat response from the router. We'll trigger it once below
    // after the subscription is initialized to make sure it works.
    const firstHeartbeat = mockRouterCheckResponse();
    // Advance timers to trigger the heartbeat once. This consumes the one
    // heartbeat mock from above.
    vi.advanceTimersByTime(2000);
    await firstHeartbeat;

    // Next we'll trigger some subscription events. In advance, we'll mock the 2
    // router responses.
    const updates = Promise.all([
      mockRouterNextResponse({ payload: { count: 1 } }),
      mockRouterNextResponse({
        payload: { count: 2 },
      }),
    ]);

    // Trigger a couple updates. These send `next` requests to the router.
    logger.debug('TESTING: Triggering first update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    logger.debug('TESTING: Triggering second update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );
    await updates;

    // When we shutdown the server, we'll stop listening for subscription
    // updates, await unresolved requests, and send a `complete` request to the
    // router for each active subscription.
    const completeRequest = mockRouterCompleteResponse();

    await server.stop();
    await completeRequest;

    // The heartbeat should be cleaned up at this point. There is no second
    // heartbeat mock, so if it ticks again it'll throw an error.
    vi.advanceTimersByTime(5000);

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
      [
        "SubscriptionCallback[1234-cats]: Received new subscription request",
        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
        "SubscriptionManager[1234-cats]: \`check\` request successful",
        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
        "TESTING: Triggering first update",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "TESTING: Triggering second update",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
        "SubscriptionManager[1234-cats]: \`complete\` request successful",
        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
        "SubscriptionManager[1234-cats]: Subscription completed without errors",
        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
      ]
    `);
  });

  it('handles multiple callback urls', async () => {
    const server = await startSubscriptionServer({ logger });
    const router2 = {
      url: 'http://mock-router-url-2.com',
      id: '5678-dogs',
      verifier: 'another-verifier-token',
    };
    // Mock the initial check response from the 2 callback urls.
    mockRouterCheckResponse();
    mockRouterCheckResponse({ requestOpts: router2 });

    // Mock the heartbeat response from the routers. We'll trigger it once below
    // after the subscriptions are initialized to make sure it works.
    const heartbeats = Promise.all([
      mockRouterCheckResponse(),
      mockRouterCheckResponse({ requestOpts: router2 }),
    ]);

    // Start the subscriptions.
    const router1Result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              count
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
            },
          },
        },
      }),
    );
    const router2Result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              count
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: router2.url,
              subscriptionId: router2.id,
              verifier: router2.verifier,
            },
          },
        },
      }),
    );
    expect(router1Result.status).toEqual(200);
    expect(router2Result.status).toEqual(200);

    // Advance timers to trigger the heartbeat once. This consumes the
    // heartbeat mocks from above (one per router).
    vi.advanceTimersByTime(5000);
    await heartbeats;

    // Next we'll trigger some subscription events. In advance, we'll mock the 2
    // router responses.
    const firstUpdate = Promise.all([
      mockRouterNextResponse({ payload: { count: 1 } }),
      mockRouterNextResponse({ payload: { count: 1 }, ...router2 }),
    ]);
    const secondUpdate = Promise.all([
      mockRouterNextResponse({ payload: { count: 2 } }),
      mockRouterNextResponse({ payload: { count: 2 }, ...router2 }),
    ]);

    // Trigger a couple updates. These send `next` requests to the router.
    logger.debug('TESTING: Triggering first update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );
    await firstUpdate;

    logger.debug('TESTING: Triggering second update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );
    await secondUpdate;

    // When we shutdown the server, we'll stop listening for subscription
    // updates, await unresolved requests, and send a `complete` request to the
    // router for each active subscription.
    const completeRequests = Promise.all([
      mockRouterCompleteResponse(),
      mockRouterCompleteResponse(router2),
    ]);

    await server.stop();
    await completeRequests;

    // The heartbeat should be cleaned up at this point. There is no second
    // heartbeat mock, so if it ticks again it'll throw an error.
    vi.advanceTimersByTime(5000);

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
      [
        "SubscriptionCallback[1234-cats]: Received new subscription request",
        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
        "SubscriptionManager[1234-cats]: \`check\` request successful",
        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
        "SubscriptionCallback[5678-dogs]: Received new subscription request",
        "SubscriptionManager[5678-dogs]: Sending \`check\` request to router",
        "SubscriptionManager[5678-dogs]: \`check\` request successful",
        "SubscriptionManager[5678-dogs]: Starting new heartbeat interval for http://mock-router-url-2.com",
        "SubscriptionCallback[5678-dogs]: Starting graphql-js subscription",
        "SubscriptionCallback[5678-dogs]: graphql-js subscription successful",
        "SubscriptionManager[5678-dogs]: Listening to graphql-js subscription",
        "SubscriptionCallback[5678-dogs]: Responding to original subscription request",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url-2.com for ID: 5678-dogs",
        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
        "SubscriptionManager: Heartbeat received response for ID: 5678-dogs",
        "SubscriptionManager: Heartbeat request successful, ID: 5678-dogs",
        "TESTING: Triggering first update",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[5678-dogs]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[5678-dogs]: \`next\` request successful",
        "TESTING: Triggering second update",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[5678-dogs]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[5678-dogs]: \`next\` request successful",
        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
        "SubscriptionManager[5678-dogs]: Sending \`complete\` request to router",
        "SubscriptionManager[1234-cats]: \`complete\` request successful",
        "SubscriptionManager[5678-dogs]: \`complete\` request successful",
        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
        "SubscriptionManager: Terminating subscriptions for ID: 5678-dogs",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url-2.com",
        "SubscriptionManager[1234-cats]: Subscription completed without errors",
        "SubscriptionManager[5678-dogs]: Subscription completed without errors",
        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
      ]
    `);
  });

  it('cancels heartbeat on 404', async () => {
    const server = await startSubscriptionServer({ logger });
    const secondSubscription = {
      id: '5678-dogs',
      verifier: 'another-verifier-token',
      callbackUrl: 'http://mock-router-url.com/5678-dogs',
      path: '/5678-dogs',
    };

    mockRouterCheckResponse();
    mockRouterCheckResponse({
      requestOpts: secondSubscription,
    });
    // Mock the heartbeat response from the router. We'll trigger it once below
    // after the subscription is initialized to make sure it works.
    const heartbeats = Promise.all([
      mockRouterCheckResponse(),
      mockRouterCheckResponse({
        requestOpts: secondSubscription,
      }),
    ]);

    // Start the subscriptions; this triggers the initial check request and
    // starts the heartbeat interval. This simulates an incoming subscription
    // request from the router.
    const firstResult = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              count
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
            },
          },
        },
      }),
    );

    expect(firstResult.status).toEqual(200);

    const secondResult = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              count
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: secondSubscription.callbackUrl,
              subscriptionId: secondSubscription.id,
              verifier: secondSubscription.verifier,
            },
          },
        },
      }),
    );
    expect(secondResult.status).toEqual(200);

    // Advance timers to trigger the heartbeat. This consumes the one
    // heartbeat mock from above.
    vi.advanceTimersByTime(5000);
    await heartbeats;

    // Next we'll trigger some subscription events. In advance, we'll mock the
    // router responses.
    const firstUpdate = Promise.all([
      mockRouterNextResponse({ payload: { count: 1 } }),
      mockRouterNextResponse({ payload: { count: 1 }, ...secondSubscription }),
    ]);

    const secondUpdate = Promise.all([
      mockRouterNextResponse({ payload: { count: 2 } }),
      mockRouterNextResponse({ payload: { count: 2 }, ...secondSubscription }),
    ]);

    // Trigger a couple updates. These send `next` requests to the router.
    logger.debug('TESTING: Triggering first update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    await firstUpdate;

    logger.debug('TESTING: Triggering second update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    await secondUpdate;

    // We've established two subscriptions are functional at this point. Now
    // let's have the router invalidate them with a 404 heartbeat.
    const secondHeartbeats = Promise.all([
      mockRouterCheckResponse({ statusCode: 404 }),
      mockRouterCheckResponse({
        requestOpts: secondSubscription,
        statusCode: 404,
      }),
    ]);

    vi.advanceTimersByTime(5000);
    await secondHeartbeats;

    // Trigger a 3rd update to make sure both subscriptions are cancelled.
    logger.debug('TESTING: Triggering third update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    // The heartbeat should be cleaned up at this point. There is no remaining
    // heartbeat mock, so if it ticks again it'll throw an error.
    vi.advanceTimersByTime(5000);

    await server.stop();

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
      [
        "SubscriptionCallback[1234-cats]: Received new subscription request",
        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
        "SubscriptionManager[1234-cats]: \`check\` request successful",
        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
        "SubscriptionCallback[5678-dogs]: Received new subscription request",
        "SubscriptionManager[5678-dogs]: Sending \`check\` request to router",
        "SubscriptionManager[5678-dogs]: \`check\` request successful",
        "SubscriptionManager[5678-dogs]: Starting new heartbeat interval for http://mock-router-url.com/5678-dogs",
        "SubscriptionCallback[5678-dogs]: Starting graphql-js subscription",
        "SubscriptionCallback[5678-dogs]: graphql-js subscription successful",
        "SubscriptionManager[5678-dogs]: Listening to graphql-js subscription",
        "SubscriptionCallback[5678-dogs]: Responding to original subscription request",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com/5678-dogs for ID: 5678-dogs",
        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
        "SubscriptionManager: Heartbeat received response for ID: 5678-dogs",
        "SubscriptionManager: Heartbeat request successful, ID: 5678-dogs",
        "TESTING: Triggering first update",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[5678-dogs]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[5678-dogs]: \`next\` request successful",
        "TESTING: Triggering second update",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[5678-dogs]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[5678-dogs]: \`next\` request successful",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com/5678-dogs for ID: 5678-dogs",
        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
        "SubscriptionManager: Heartbeat request received invalid ID: 1234-cats",
        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
        "SubscriptionManager: Heartbeat received response for ID: 5678-dogs",
        "SubscriptionManager: Heartbeat request received invalid ID: 5678-dogs",
        "SubscriptionManager: Terminating subscriptions for ID: 5678-dogs",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com/5678-dogs",
        "SubscriptionManager[1234-cats]: Subscription completed without errors",
        "SubscriptionManager[5678-dogs]: Subscription completed without errors",
        "TESTING: Triggering third update",
        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
      ]
    `);
  });

  it('handles router termination via 404', async () => {
    const server = await startSubscriptionServer({ logger });

    mockRouterCheckResponse();
    // Mock the heartbeat response from the router. We'll trigger it once below
    // after the subscription is initialized to make sure it works.
    const heartbeat = mockRouterCheckResponse();

    // Start the subscriptions; this triggers the initial check request and
    // starts the heartbeat interval. This simulates an incoming subscription
    // request from the router.
    const result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              count
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
            },
          },
        },
      }),
    );

    expect(result.status).toEqual(200);

    // Advance timers to trigger the heartbeat. This consumes the one
    // heartbeat mock from above.
    vi.advanceTimersByTime(5000);
    await heartbeat;

    // Next we'll trigger some subscription events. In advance, we'll mock the
    // router responses.
    const firstUpdate = mockRouterNextResponse({ payload: { count: 1 } });
    const secondUpdate = mockRouterNextResponse({ payload: { count: 2 } });

    // Trigger a couple updates. These send `next` requests to the router.
    logger.debug('TESTING: Triggering first update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    await firstUpdate;

    logger.debug('TESTING: Triggering second update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    await secondUpdate;

    // We've established two subscriptions are functional at this point. Now
    // let's have the router invalidate them with a 404 response to the `next`.
    const terminationResponse = mockRouterNextResponse({
      statusCode: 404,
      payload: { count: 3 },
    });

    // Trigger a 3rd update to make sure both subscriptions are cancelled.
    logger.debug('TESTING: Triggering third (terminating) update');
    await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            mutation {
              addOne
            }
          `,
        },
      }),
    );

    await terminationResponse;

    await server.stop();

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
              [
                "SubscriptionCallback[1234-cats]: Received new subscription request",
                "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
                "SubscriptionManager[1234-cats]: \`check\` request successful",
                "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
                "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
                "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
                "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
                "SubscriptionCallback[1234-cats]: Responding to original subscription request",
                "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
                "TESTING: Triggering first update",
                "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
                "SubscriptionManager[1234-cats]: \`next\` request successful",
                "TESTING: Triggering second update",
                "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
                "SubscriptionManager[1234-cats]: \`next\` request successful",
                "TESTING: Triggering third (terminating) update",
                "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
                "SubscriptionManager[1234-cats]: \`next\` request received 404, terminating subscription",
                "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
                "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
                "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
                "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
              ]
          `);
  });

  it('logs rather than rejects when closing the source fails on router termination', async () => {
    const server = await startSubscriptionServer({ logger });

    mockRouterCheckResponse();

    const result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              closeFails
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
              heartbeatIntervalMs: 0,
            },
          },
        },
      }),
    );
    expect(result.status).toEqual(200);

    // The router answers the first `next` with a 404, which terminates the
    // subscription and closes its source. The source rejects when closed.
    const terminationResponse = mockRouterNextResponse({
      statusCode: 404,
      payload: { closeFails: 1 },
    });
    await terminationResponse;
    // The 404 is processed after the mock has replied, and the rejected close
    // settles a few ticks after that.
    const expectedWarning =
      "WARN: SubscriptionManager[1234-cats]: Error while closing the subscription's async iterator: could not unsubscribe";
    for (
      let i = 0;
      i < 200 && !logger.orderOfOperations.includes(expectedWarning);
      i++
    ) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    await server.stop();

    expect(logger.orderOfOperations).toContain(expectedWarning);
  });

  it('sends a `complete` when a subscription terminates successfully', async () => {
    const server = await startSubscriptionServer({ logger });

    // Mock the initial check response from the router.
    mockRouterCheckResponse();
    // Mock the first response from the router in response to the first
    // subscription event / update
    mockRouterNextResponse({
      payload: { terminatesSuccessfully: true },
    });
    // The subscription completes after the first update, so it should fire a
    // `complete` request to the router.
    const completeRequest = mockRouterCompleteResponse();

    // Start the subscription; this triggers the initial check request and
    // starts the heartbeat interval. This simulates an incoming subscription
    // request from the router.
    const result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              terminatesSuccessfully
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
            },
          },
        },
      }),
    );
    // The response to the router's initial request should be status 200
    expect(result.status).toEqual(200);

    await completeRequest;

    // The heartbeat should be cleaned up at this point. There is no remaining
    // heartbeat mock, so if it ticks again it'll throw an error.
    vi.advanceTimersByTime(5000);

    // When we shutdown the server, we'll stop listening for subscription
    // updates, await unresolved requests, and send a `complete` request to the
    // router for each active subscription (in this case they've already
    // completed themselves and cleaned up before this is called).
    await server.stop();

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
      [
        "SubscriptionCallback[1234-cats]: Received new subscription request",
        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
        "SubscriptionManager[1234-cats]: \`check\` request successful",
        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
        "SubscriptionManager[1234-cats]: \`next\` request successful",
        "SubscriptionManager[1234-cats]: Subscription completed without errors",
        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
        "SubscriptionManager[1234-cats]: \`complete\` request successful",
        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
      ]
    `);
  });

  it('sends a `complete` with errors when a subscription throws an error', async () => {
    const server = await startSubscriptionServer({ logger });

    mockRouterCheckResponse();
    mockRouterCheckResponse();
    const completeRequest = mockRouterCompleteResponse({
      errors: [{ message: "The subscription generator didn't catch this!" }],
    });

    const result = await server.executeHTTPGraphQLRequest(
      buildHTTPGraphQLRequest({
        body: {
          query: `#graphql
            subscription {
              throwsError
            }
          `,
          extensions: {
            subscription: {
              callbackUrl: 'http://mock-router-url.com',
              subscriptionId: '1234-cats',
              verifier: 'my-verifier-token',
            },
          },
        },
      }),
    );
    expect(result.status).toEqual(200);

    vi.advanceTimersByTime(5000);

    await completeRequest;
    await server.stop();

    expect(logger.orderOfOperations).toMatchInlineSnapshot(`
      [
        "SubscriptionCallback[1234-cats]: Received new subscription request",
        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
        "SubscriptionManager[1234-cats]: \`check\` request successful",
        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
        "ERROR: SubscriptionManager[1234-cats]: Generator threw an error, terminating subscription: The subscription generator didn't catch this!",
        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router with errors",
        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
        "SubscriptionManager[1234-cats]: \`complete\` request successful",
        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
      ]
    `);
  });

  describe('error handling', () => {
    it('encounters errors on initial `check`', async () => {
      const server = await startSubscriptionServer({ logger });

      // Mock the failed check response from the router.
      mockRouterCheckResponse({
        statusCode: 400,
        responseBody: 'Invalid subscription ID provided',
      });

      // This triggers the check request which will fail.
      const result = await server.executeHTTPGraphQLRequest(
        buildHTTPGraphQLRequest({
          body: {
            query: `#graphql
            subscription {
              count
            }
          `,
            extensions: {
              subscription: {
                callbackUrl: 'http://mock-router-url.com',
                subscriptionId: '1234-cats',
                verifier: 'my-verifier-token',
              },
            },
          },
        }),
      );

      expect(result.status).toEqual(500);
      assert(result.body.kind === 'complete');
      expect(JSON.parse(result.body.string)).toMatchInlineSnapshot(`
                  {
                    "data": null,
                    "errors": [
                      {
                        "message": "\`check\` request failed with unexpected status code: 400, terminating subscription",
                      },
                    ],
                  }
              `);

      // Trigger the heartbeat interval just to make sure it doesn't actually
      // happen in this case (we haven't mocked it, so if it fires it will
      // trigger an error and fail the test).
      vi.advanceTimersByTime(5000);

      await server.stop();

      expect(logger.orderOfOperations).toMatchInlineSnapshot(`
                  [
                    "SubscriptionCallback[1234-cats]: Received new subscription request",
                    "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
                    "SubscriptionManager[1234-cats]: \`check\` request failed with unexpected status code: 400, terminating subscription",
                    "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
                    "ERROR: SubscriptionManager: No subscriptions found for http://mock-router-url.com, skipping termination",
                    "ERROR: SubscriptionCallback[1234-cats]: \`check\` request failed: \`check\` request failed with unexpected status code: 400, terminating subscription",
                    "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
                    "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
                  ]
              `);
    });

    it('logs when the `complete` for a failed subscription cannot be delivered', async () => {
      const server = await startSubscriptionServer({ logger });

      mockRouterCheckResponse();

      // The initial request plus 5 retries all fail.
      const errors = [
        {
          message:
            'The subscription field "invalidSubscriptionField" is not defined.',
          locations: [{ line: 3, column: 15 }],
        },
      ];
      const completeRequests = Promise.all(
        Array.from({ length: 6 }, () =>
          mockRouterCompleteResponse({ errors, statusCode: 500 }),
        ),
      );

      const response = await server.executeHTTPGraphQLRequest(
        buildHTTPGraphQLRequest({
          body: {
            query: `#graphql
            subscription {
              invalidSubscriptionField
            }
          `,
            extensions: {
              subscription: {
                callbackUrl: 'http://mock-router-url.com',
                subscriptionId: '1234-cats',
                verifier: 'my-verifier-token',
                heartbeatIntervalMs: 0,
              },
            },
          },
        }),
      );
      expect(response.status).toEqual(400);
      await completeRequests;
      await server.stop();

      expect(logger.orderOfOperations).toContain(
        'ERROR: SubscriptionCallback[1234-cats]: `complete` request failed: Error: `complete` request failed with unexpected status code: 500',
      );
    });

    it('encounters errors on subscription', async () => {
      const server = await startSubscriptionServer({ logger });

      // Mock the initial check response.
      mockRouterCheckResponse();

      const completeRequest = mockRouterCompleteResponse({
        errors: [
          {
            message:
              'The subscription field "invalidSubscriptionField" is not defined.',
            locations: [{ line: 3, column: 15 }],
          },
        ],
      });

      // Trigger an invalid subscription
      const response = await server.executeHTTPGraphQLRequest(
        buildHTTPGraphQLRequest({
          body: {
            query: `#graphql
            subscription {
              invalidSubscriptionField
            }
          `,
            extensions: {
              subscription: {
                callbackUrl: 'http://mock-router-url.com',
                subscriptionId: '1234-cats',
                verifier: 'my-verifier-token',
              },
            },
          },
        }),
      );
      expect(response.status).toEqual(400);
      assert(response.body.kind === 'complete');
      expect(JSON.parse(response.body.string)).toEqual({
        errors: [
          {
            message:
              'Cannot query field "invalidSubscriptionField" on type "Subscription".',
            locations: [{ line: 3, column: 15 }],
            extensions: {
              code: 'GRAPHQL_VALIDATION_FAILED',
            },
          },
        ],
      });

      // The heartbeat is initialized just before awaiting the subscription.
      // So in this case where the subscription throws, there will be one
      // heartbeat before the subscription is cleaned up.
      mockRouterCheckResponse();

      vi.advanceTimersByTime(5000);

      await completeRequest;
      await server.stop();
      expect(logger.orderOfOperations).toMatchInlineSnapshot(`
        [
          "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
          "SubscriptionManager[1234-cats]: \`check\` request successful",
          "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
          "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
          "ERROR: SubscriptionCallback[1234-cats]: graphql-js subscription unsuccessful: [
        	The subscription field "invalidSubscriptionField" is not defined.
        ]",
          "SubscriptionManager[1234-cats]: Sending \`complete\` request to router with errors",
          "SubscriptionManager[1234-cats]: \`complete\` request successful",
          "SubscriptionCallback[1234-cats]: Responding to original subscription request",
          "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
          "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
          "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
          "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
          "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
        ]
      `);
    });

    it('handles failed heartbeats', async () => {
      const server = await startSubscriptionServer({ logger });

      // Mock the initial check response from the router.
      mockRouterCheckResponse();

      // Start the subscription; this triggers the initial check request and
      // starts the heartbeat interval. This simulates an incoming subscription
      // request from the router.
      const result = await server.executeHTTPGraphQLRequest(
        buildHTTPGraphQLRequest({
          body: {
            query: `#graphql
            subscription {
              count
            }
          `,
            extensions: {
              subscription: {
                callbackUrl: 'http://mock-router-url.com',
                subscriptionId: '1234-cats',
                verifier: 'my-verifier-token',
              },
            },
          },
        }),
      );

      expect(result.status).toEqual(200);

      // 5 failures is the limit before the heartbeat is cancelled. We expect to
      // see 5 errors and then a final error indicating the heartbeat was
      // cancelled in the log snapshot below.
      for (let i = 0; i < 5; i++) {
        // mock heartbeat response failure
        nock('http://mock-router-url.com')
          .matchHeader('content-type', 'application/json')
          .post('/', {
            kind: 'subscription',
            action: 'check',
            id: '1234-cats',
            verifier: 'my-verifier-token',
          })
          .replyWithError('network request error');
        // trigger heartbeat
        vi.advanceTimersByTime(5000);
      }

      await server.stop();

      expect(logger.orderOfOperations).toMatchInlineSnapshot(`
        [
          "SubscriptionCallback[1234-cats]: Received new subscription request",
          "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
          "SubscriptionManager[1234-cats]: \`check\` request successful",
          "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
          "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
          "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
          "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
          "SubscriptionCallback[1234-cats]: Responding to original subscription request",
          "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
          "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
          "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (1 consecutive): fetch failed",
          "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
          "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (2 consecutive): fetch failed",
          "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
          "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (3 consecutive): fetch failed",
          "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
          "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (4 consecutive): fetch failed",
          "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
          "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (5 consecutive): fetch failed",
          "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed 5 times, terminating subscriptions and heartbeat interval: fetch failed",
          "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
          "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
          "SubscriptionManager[1234-cats]: Subscription completed without errors",
          "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
        ]
      `);
    });

    it('handles failed heartbeats with unexpected status codes', async () => {
      const server = await startSubscriptionServer({ logger });

      // Mock the initial check response from the router.
      mockRouterCheckResponse();

      // Start the subscription; this triggers the initial check request and
      // starts the heartbeat interval. This simulates an incoming subscription
      // request from the router.
      const result = await server.executeHTTPGraphQLRequest(
        buildHTTPGraphQLRequest({
          body: {
            query: `#graphql
            subscription {
              count
            }
          `,
            extensions: {
              subscription: {
                callbackUrl: 'http://mock-router-url.com',
                subscriptionId: '1234-cats',
                verifier: 'my-verifier-token',
              },
            },
          },
        }),
      );

      expect(result.status).toEqual(200);

      // 5 failures is the limit before the heartbeat is cancelled. We expect to
      // see 5 errors and then a final error indicating the heartbeat was
      // cancelled in the log snapshot below.
      for (let i = 0; i < 5; i++) {
        // mock heartbeat response failure
        nock('http://mock-router-url.com')
          .matchHeader('content-type', 'application/json')
          .post('/', {
            kind: 'subscription',
            action: 'check',
            id: '1234-cats',
            verifier: 'my-verifier-token',
          })
          .reply(500);
        // trigger heartbeat
        vi.advanceTimersByTime(5000);
      }

      await server.stop();

      expect(logger.orderOfOperations).toMatchInlineSnapshot(`
                  [
                    "SubscriptionCallback[1234-cats]: Received new subscription request",
                    "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
                    "SubscriptionManager[1234-cats]: \`check\` request successful",
                    "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
                    "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
                    "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
                    "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
                    "SubscriptionCallback[1234-cats]: Responding to original subscription request",
                    "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                    "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
                    "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                    "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (1 consecutive): Unexpected status code: 500",
                    "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                    "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                    "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (2 consecutive): Unexpected status code: 500",
                    "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                    "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                    "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (3 consecutive): Unexpected status code: 500",
                    "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                    "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                    "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (4 consecutive): Unexpected status code: 500",
                    "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                    "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                    "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed (5 consecutive): Unexpected status code: 500",
                    "ERROR: SubscriptionManager[1234-cats]: Heartbeat request failed 5 times, terminating subscriptions and heartbeat interval: Unexpected status code: 500",
                    "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
                    "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
                    "SubscriptionManager[1234-cats]: Subscription completed without errors",
                    "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
                  ]
              `);
    });

    describe('retries', () => {
      it('failed `check` requests', async () => {
        const server = await startSubscriptionServer({ logger });

        // Mock the initial check response from the router. We'll fail a couple
        // first to test the retry logic.
        mockRouterCheckResponseWithError();
        mockRouterCheckResponseWithError();
        mockRouterCheckResponse();

        // Start the subscription; this triggers the initial check request and
        // starts the heartbeat interval. This simulates an incoming subscription
        // request from the router.
        const result = await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            subscription {
              count
            }
          `,
              extensions: {
                subscription: {
                  callbackUrl: 'http://mock-router-url.com',
                  subscriptionId: '1234-cats',
                  verifier: 'my-verifier-token',
                },
              },
            },
          }),
        );

        expect(result.status).toEqual(200);

        // Mock the heartbeat response from the router. We'll trigger it once below
        // after the subscription is initialized to make sure it works.
        const firstHeartbeat = mockRouterCheckResponse();
        // Advance timers to trigger the heartbeat once. This consumes the one
        // heartbeat mock from above.
        vi.advanceTimersByTime(5000);
        await firstHeartbeat;

        // Mock the update from the router, we'll trigger it below
        const update = mockRouterNextResponse({ payload: { count: 1 } });

        // Trigger a couple updates. These send `next` requests to the router.
        logger.debug('TESTING: Triggering first update');
        await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
                mutation {
                  addOne
                }
              `,
            },
          }),
        );

        await update;

        // When we shutdown the server, we'll stop listening for subscription
        // updates, await unresolved requests, and send a `complete` request to the
        // router for each active subscription.
        const completeRequest = mockRouterCompleteResponse();

        await server.stop();
        await completeRequest;

        // The heartbeat should be cleaned up at this point. There is no second
        // heartbeat mock, so if it ticks again it'll throw an error.
        vi.advanceTimersByTime(5000);

        expect(logger.orderOfOperations).toMatchInlineSnapshot(`
          [
            "SubscriptionCallback[1234-cats]: Received new subscription request",
            "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
            "WARN: SubscriptionManager[1234-cats]: Retrying \`check\` request (attempt 1) due to error: fetch failed",
            "WARN: SubscriptionManager[1234-cats]: Retrying \`check\` request (attempt 2) due to error: fetch failed",
            "SubscriptionManager[1234-cats]: \`check\` request successful",
            "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
            "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
            "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
            "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
            "SubscriptionCallback[1234-cats]: Responding to original subscription request",
            "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
            "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
            "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
            "TESTING: Triggering first update",
            "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
            "SubscriptionManager[1234-cats]: \`next\` request successful",
            "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
            "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
            "SubscriptionManager[1234-cats]: \`complete\` request successful",
            "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
            "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
            "SubscriptionManager[1234-cats]: Subscription completed without errors",
            "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
          ]
        `);
      });

      it('failed `next` requests', async () => {
        const server = await startSubscriptionServer({ logger });

        // Mock the initial check response from the router.
        mockRouterCheckResponse();

        // Start the subscription; this triggers the initial check request and
        // starts the heartbeat interval. This simulates an incoming subscription
        // request from the router.
        const result = await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            subscription {
              count
            }
          `,
              extensions: {
                subscription: {
                  callbackUrl: 'http://mock-router-url.com',
                  subscriptionId: '1234-cats',
                  verifier: 'my-verifier-token',
                },
              },
            },
          }),
        );

        expect(result.status).toEqual(200);

        // Mock the heartbeat response from the router. We'll trigger it once below
        // after the subscription is initialized to make sure it works.
        const firstHeartbeat = mockRouterCheckResponse();
        // Advance timers to trigger the heartbeat once. This consumes the one
        // heartbeat mock from above.
        vi.advanceTimersByTime(5000);
        await firstHeartbeat;

        // Next we'll trigger some subscription events. In advance, we'll mock the
        // router responses. These responses will fail the first 3 times and
        // succeed on the 4th. The retry logic is expected to handle this
        // gracefully.
        const updates = Promise.all([
          mockRouterNextResponse({ payload: { count: 1 }, statusCode: 500 }),
          mockRouterNextResponse({ payload: { count: 1 }, statusCode: 500 }),
          mockRouterNextResponse({ payload: { count: 1 }, statusCode: 500 }),
          mockRouterNextResponse({ payload: { count: 1 } }),
          mockRouterNextResponse({ payload: { count: 2 }, statusCode: 500 }),
          mockRouterNextResponse({ payload: { count: 2 }, statusCode: 500 }),
          mockRouterNextResponse({ payload: { count: 2 }, statusCode: 500 }),
          mockRouterNextResponse({ payload: { count: 2 } }),
        ]);

        // Trigger a couple updates. These send `next` requests to the router.
        logger.debug('TESTING: Triggering first update');
        await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            mutation {
              addOne
            }
          `,
            },
          }),
        );

        logger.debug('TESTING: Triggering second update');
        await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            mutation {
              addOne
            }
          `,
            },
          }),
        );

        await updates;

        // When we shutdown the server, we'll stop listening for subscription
        // updates, await unresolved requests, and send a `complete` request to the
        // router for each active subscription.
        const completeRequest = mockRouterCompleteResponse();

        await server.stop();
        await completeRequest;

        // The heartbeat should be cleaned up at this point. There is no second
        // heartbeat mock, so if it ticks again it'll throw an error.
        vi.advanceTimersByTime(5000);

        expect(logger.orderOfOperations).toMatchInlineSnapshot(`
                      [
                        "SubscriptionCallback[1234-cats]: Received new subscription request",
                        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
                        "SubscriptionManager[1234-cats]: \`check\` request successful",
                        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
                        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
                        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
                        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
                        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
                        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
                        "TESTING: Triggering first update",
                        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
                        "TESTING: Triggering second update",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 1) due to error: \`next\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 2) due to error: \`next\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 3) due to error: \`next\` request failed with unexpected status code: 500",
                        "SubscriptionManager[1234-cats]: \`next\` request successful",
                        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 1) due to error: \`next\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 2) due to error: \`next\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 3) due to error: \`next\` request failed with unexpected status code: 500",
                        "SubscriptionManager[1234-cats]: \`next\` request successful",
                        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
                        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
                        "SubscriptionManager[1234-cats]: \`complete\` request successful",
                        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
                        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
                        "SubscriptionManager[1234-cats]: Subscription completed without errors",
                        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
                      ]
                  `);
      });

      it('failed `complete` requests', async () => {
        const server = await startSubscriptionServer({ logger });

        // Mock the initial check response from the router.
        mockRouterCheckResponse();

        // Start the subscription; this triggers the initial check request and
        // starts the heartbeat interval. This simulates an incoming subscription
        // request from the router.
        const result = await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            subscription {
              count
            }
          `,
              extensions: {
                subscription: {
                  callbackUrl: 'http://mock-router-url.com',
                  subscriptionId: '1234-cats',
                  verifier: 'my-verifier-token',
                },
              },
            },
          }),
        );

        expect(result.status).toEqual(200);

        // Mock the heartbeat response from the router. We'll trigger it once below
        // after the subscription is initialized to make sure it works.
        const firstHeartbeat = mockRouterCheckResponse();
        // Advance timers to trigger the heartbeat once. This consumes the one
        // heartbeat mock from above.
        vi.advanceTimersByTime(5000);
        await firstHeartbeat;

        // Mock the response to the upcoming subscription update.
        const update = mockRouterNextResponse({ payload: { count: 1 } });

        // Trigger a couple updates. These send `next` requests to the router.
        logger.debug('TESTING: Triggering first update');
        await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            mutation {
              addOne
            }
          `,
            },
          }),
        );

        await update;

        // The server will send a `complete` request when it shuts down. Here we
        // test that the retry logic works for sending `complete` requests.
        const completeRetries = Promise.all([
          mockRouterCompleteResponse({ statusCode: 500 }),
          mockRouterCompleteResponse({ statusCode: 500 }),
          mockRouterCompleteResponse(),
        ]);

        await server.stop();
        await completeRetries;

        // The heartbeat should be cleaned up at this point. There is no second
        // heartbeat mock, so if it ticks again it'll throw an error.
        vi.advanceTimersByTime(5000);

        expect(logger.orderOfOperations).toMatchInlineSnapshot(`
                      [
                        "SubscriptionCallback[1234-cats]: Received new subscription request",
                        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
                        "SubscriptionManager[1234-cats]: \`check\` request successful",
                        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
                        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
                        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
                        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
                        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
                        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
                        "TESTING: Triggering first update",
                        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
                        "SubscriptionManager[1234-cats]: \`next\` request successful",
                        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
                        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`complete\` request (attempt 1) due to error: \`complete\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`complete\` request (attempt 2) due to error: \`complete\` request failed with unexpected status code: 500",
                        "SubscriptionManager[1234-cats]: \`complete\` request successful",
                        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
                        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
                        "SubscriptionManager[1234-cats]: Subscription completed without errors",
                        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
                      ]
                  `);
      });

      it('`complete` requests to failure', async () => {
        const server = await startSubscriptionServer({ logger });

        // Mock the initial check response from the router.
        mockRouterCheckResponse();

        // Start the subscription; this triggers the initial check request and
        // starts the heartbeat interval. This simulates an incoming subscription
        // request from the router.
        const result = await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            subscription {
              count
            }
          `,
              extensions: {
                subscription: {
                  callbackUrl: 'http://mock-router-url.com',
                  subscriptionId: '1234-cats',
                  verifier: 'my-verifier-token',
                },
              },
            },
          }),
        );

        expect(result.status).toEqual(200);

        // Mock the heartbeat response from the router. We'll trigger it once below
        // after the subscription is initialized to make sure it works.
        const firstHeartbeat = mockRouterCheckResponse();
        // Advance timers to trigger the heartbeat once. This consumes the one
        // heartbeat mock from above.
        vi.advanceTimersByTime(5000);
        await firstHeartbeat;

        // Mock the response to the upcoming subscription update.
        const update = mockRouterNextResponse({ payload: { count: 1 } });

        // Trigger a couple updates. These send `next` requests to the router.
        logger.debug('TESTING: Triggering first update');
        await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            mutation {
              addOne
            }
          `,
            },
          }),
        );

        await update;

        // The server will send a `complete` request when it shuts down. Here we
        // test that the server will retry max 5 times and give up.
        const completeRetries = Promise.all([
          mockRouterCompleteResponse({ statusCode: 500 }),
          mockRouterCompleteResponse({ statusCode: 500 }),
          mockRouterCompleteResponse({ statusCode: 500 }),
          mockRouterCompleteResponse({ statusCode: 500 }),
          mockRouterCompleteResponse({ statusCode: 500 }),
        ]);

        await server.stop();
        await completeRetries;

        // The heartbeat should be cleaned up at this point. There is no second
        // heartbeat mock, so if it ticks again it'll throw an error.
        vi.advanceTimersByTime(5000);

        expect(logger.orderOfOperations).toMatchInlineSnapshot(`
                      [
                        "SubscriptionCallback[1234-cats]: Received new subscription request",
                        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
                        "SubscriptionManager[1234-cats]: \`check\` request successful",
                        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
                        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
                        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
                        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
                        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
                        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
                        "TESTING: Triggering first update",
                        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
                        "SubscriptionManager[1234-cats]: \`next\` request successful",
                        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
                        "SubscriptionManager[1234-cats]: Sending \`complete\` request to router",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`complete\` request (attempt 1) due to error: \`complete\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`complete\` request (attempt 2) due to error: \`complete\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`complete\` request (attempt 3) due to error: \`complete\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`complete\` request (attempt 4) due to error: \`complete\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`complete\` request (attempt 5) due to error: \`complete\` request failed with unexpected status code: 500",
                        "ERROR: SubscriptionManager[1234-cats]: \`complete\` request failed: \`complete\` request failed with unexpected status code: 500",
                        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
                        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
                        "SubscriptionManager[1234-cats]: Subscription completed without errors",
                        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
                      ]
                  `);
      });

      it('terminates subscription after max retries `next` requests', async () => {
        const server = await startSubscriptionServer({ logger });

        // Mock the initial check response from the router.
        mockRouterCheckResponse();

        // Start the subscription; this triggers the initial check request and
        // starts the heartbeat interval. This simulates an incoming subscription
        // request from the router.
        const result = await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            subscription {
              count
            }
          `,
              extensions: {
                subscription: {
                  callbackUrl: 'http://mock-router-url.com',
                  subscriptionId: '1234-cats',
                  verifier: 'my-verifier-token',
                },
              },
            },
          }),
        );

        expect(result.status).toEqual(200);

        // Mock the heartbeat response from the router. We'll trigger it once below
        // after the subscription is initialized to make sure it works.
        const firstHeartbeat = mockRouterCheckResponse();
        // Advance timers to trigger the heartbeat once. This consumes the one
        // heartbeat mock from above.
        vi.advanceTimersByTime(5000);
        await firstHeartbeat;

        // 5 failures to hit the retry limit
        const updates = Promise.all(
          [...new Array(5)].map(() =>
            mockRouterNextResponse({
              payload: { count: 1 },
              statusCode: 500,
            }),
          ),
        );

        // Trigger a couple updates. These send `next` requests to the router.
        logger.debug('TESTING: Triggering first update');
        await server.executeHTTPGraphQLRequest(
          buildHTTPGraphQLRequest({
            body: {
              query: `#graphql
            mutation {
              addOne
            }
          `,
            },
          }),
        );

        // After 5 failures, the plugin will terminate the subscriptions without
        // sending a `complete` request.
        await updates;
        // Jest needs a little help here to finish handling the retry failures
        // and cancel the subscription.
        await new Promise((resolve) => setTimeout(resolve, 100));
        await server.stop();

        // The heartbeat should be cleaned up at this point. There is no second
        // heartbeat mock, so if it ticks again it'll throw an error.
        vi.advanceTimersByTime(5000);

        expect(logger.orderOfOperations).toMatchInlineSnapshot(`
                      [
                        "SubscriptionCallback[1234-cats]: Received new subscription request",
                        "SubscriptionManager[1234-cats]: Sending \`check\` request to router",
                        "SubscriptionManager[1234-cats]: \`check\` request successful",
                        "SubscriptionManager[1234-cats]: Starting new heartbeat interval for http://mock-router-url.com",
                        "SubscriptionCallback[1234-cats]: Starting graphql-js subscription",
                        "SubscriptionCallback[1234-cats]: graphql-js subscription successful",
                        "SubscriptionManager[1234-cats]: Listening to graphql-js subscription",
                        "SubscriptionCallback[1234-cats]: Responding to original subscription request",
                        "SubscriptionManager: Sending \`check\` request to http://mock-router-url.com for ID: 1234-cats",
                        "SubscriptionManager: Heartbeat received response for ID: 1234-cats",
                        "SubscriptionManager: Heartbeat request successful, ID: 1234-cats",
                        "TESTING: Triggering first update",
                        "SubscriptionManager[1234-cats]: Sending \`next\` request to router",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 1) due to error: \`next\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 2) due to error: \`next\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 3) due to error: \`next\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 4) due to error: \`next\` request failed with unexpected status code: 500",
                        "WARN: SubscriptionManager[1234-cats]: Retrying \`next\` request (attempt 5) due to error: \`next\` request failed with unexpected status code: 500",
                        "ERROR: SubscriptionManager[1234-cats]: \`next\` request failed, terminating subscription: \`next\` request failed with unexpected status code: 500",
                        "SubscriptionManager: Terminating subscriptions for ID: 1234-cats",
                        "SubscriptionManager: Terminating heartbeat interval for http://mock-router-url.com",
                        "SubscriptionCallback: Server is shutting down. Cleaning up outstanding subscriptions and heartbeat intervals",
                        "SubscriptionCallback: Successfully cleaned up outstanding subscriptions and heartbeat intervals.",
                      ]
                  `);
      });
    });
  });
});

async function startSubscriptionServer(
  opts?: Partial<ApolloServerOptionsWithTypeDefs<BaseContext>>,
) {
  let count = 0;
  const pubsub = new PubSub();
  const server = new ApolloServer({
    plugins: [
      ApolloServerPluginSubscriptionCallback({
        // set some reasonable testing defaults
        retry: {
          maxTimeout: 50,
          minTimeout: 10,
        },
        ...(opts?.logger ? { logger: opts.logger } : undefined),
      }),
    ],
    typeDefs: `#graphql
      type Query {
        hello: String!
      }
      type Mutation {
        addOne: Boolean!
      }
      type Subscription {
        count: Int
        terminatesSuccessfully: Boolean
        throwsError: Int
        closeFails: Int
      }
    `,
    resolvers: {
      Query: {
        hello: () => 'world',
      },
      Mutation: {
        addOne: async () => {
          await pubsub.publish('ADD_ONE', { count: ++count });
          return true;
        },
      },
      Subscription: {
        count: {
          subscribe: () => pubsub.asyncIterableIterator(['ADD_ONE']),
        },
        terminatesSuccessfully: {
          subscribe: () => ({
            count: 0,
            [Symbol.asyncIterator]() {
              return {
                next: () => {
                  this.count++;
                  return {
                    value: { terminatesSuccessfully: true },
                    done: this.count > 1,
                  };
                },
              };
            },
          }),
        },
        throwsError: {
          subscribe: () => ({
            [Symbol.asyncIterator]() {
              return {
                next: () => {
                  throw new Error(
                    "The subscription generator didn't catch this!",
                  );
                },
              };
            },
          }),
        },
        // A source that keeps producing after it has been asked to close, and
        // whose close rejects. (A source that stops producing when closed is
        // closed once by graphql-js, which ignores the failure.)
        closeFails: {
          subscribe: () => ({
            [Symbol.asyncIterator]() {
              let i = 0;
              return {
                next: () =>
                  new Promise((resolve) =>
                    setTimeout(
                      () =>
                        resolve({ value: { closeFails: ++i }, done: false }),
                      10,
                    ),
                  ),
                return: async () => {
                  throw new Error('could not unsubscribe');
                },
              };
            },
          }),
        },
      },
    },
    ...opts,
  });
  await server.start();
  return server;
}

// Other attempts at this which didn't actually solve the problem::
// * Use `nock`'s reply callback to resolve a promise. At that point the reply
//   isn't done yet, so it's insufficient.
// * while (!nock.isDone()) { await new Promise(...) } - isDone is true when the
//   mock is consumed and before the reply is done, so also insufficient.
// * without the setImmediate, the upgrade from Nock v13 to Nock v14 changed
//   some subtlety of the timing so that this resolved a bit before our code
//   that processes the response runs.
// These resolve once nock has matched the request and produced its reply,
// plus a tick for the plugin to handle the response. (nock emits its
// `replied` event only when the client reads the whole response body, which
// the plugin never does for these requests, so we hook the reply instead.)
function replyAndResolve(
  interceptor: nock.Interceptor,
  statusCode: number,
  responseBody?: any,
) {
  return new Promise<void>((resolve) => {
    interceptor.reply(statusCode, () => {
      setImmediate(resolve);
      return responseBody;
    });
  });
}
function replyWithErrorAndResolve(
  interceptor: nock.Interceptor,
  message: string,
) {
  return new Promise<void>((resolve) => {
    interceptor.replyWithError(message).once('request', () => {
      setImmediate(resolve);
    });
  });
}

function mockRouterCheckResponse(opts?: {
  requestOpts?: {
    url?: string;
    id?: string;
    verifier?: string;
    path?: string;
  };
  statusCode?: number;
  responseBody?: any;
}) {
  const {
    requestOpts: {
      url = 'http://mock-router-url.com',
      id = '1234-cats',
      verifier = 'my-verifier-token',
      path = '/',
    } = {},
    statusCode = 204,
    responseBody = undefined,
  } = opts ?? {};

  return replyAndResolve(
    nock(url)
      .matchHeader('content-type', 'application/json')
      .matchHeader('subscription-protocol', 'callback/1.0')
      .post(path, {
        kind: 'subscription',
        action: 'check',
        id,
        verifier,
      }),
    statusCode,
    responseBody,
  );
}

function mockRouterCheckResponseWithError(opts?: {
  requestOpts?: {
    url?: string;
    id?: string;
    verifier?: string;
    path?: string;
  };
}) {
  const {
    requestOpts: {
      url = 'http://mock-router-url.com',
      id = '1234-cats',
      verifier = 'my-verifier-token',
      path = '/',
    } = {},
  } = opts ?? {};

  return replyWithErrorAndResolve(
    nock(url)
      .matchHeader('content-type', 'application/json')
      .matchHeader('subscription-protocol', 'callback/1.0')
      .post(path, {
        kind: 'subscription',
        action: 'check',
        id,
        verifier,
      }),
    'network request error',
  );
}

function mockRouterNextResponse(requestOpts: {
  payload: Record<string, any>;
  url?: string;
  path?: string;
  id?: string;
  verifier?: string;
  statusCode?: number;
}) {
  const {
    payload,
    url = 'http://mock-router-url.com',
    id = '1234-cats',
    path = '/',
    verifier = 'my-verifier-token',
    statusCode = 200,
  } = requestOpts;

  return replyAndResolve(
    nock(url)
      .matchHeader('content-type', 'application/json')
      .post(path, {
        kind: 'subscription',
        action: 'next',
        id,
        verifier,
        payload: { data: payload },
      }),
    statusCode,
  );
}

function mockRouterCompleteResponse(requestOpts?: {
  errors?: any[];
  url?: string;
  id?: string;
  path?: string;
  verifier?: string;
  statusCode?: number;
}) {
  const {
    errors = undefined,
    url = 'http://mock-router-url.com',
    id = '1234-cats',
    path = '/',
    verifier = 'my-verifier-token',
    statusCode = 200,
  } = requestOpts ?? {};

  return replyAndResolve(
    nock(url)
      .matchHeader('content-type', 'application/json')
      .post(path, {
        kind: 'subscription',
        action: 'complete',
        id,
        verifier,
        ...(errors && { errors }),
      }),
    statusCode,
  );
}

/**
 * Returns a logger that pushes all logs to an array. This is used validate the
 * order in which things happen within the plugin at the end of a test.
 */
function orderOfOperationsLogger() {
  const logger: Logger & { orderOfOperations: string[] } = {
    debug(msg: string) {
      this.orderOfOperations.push(msg);
    },
    info() {},
    warn(msg: string) {
      this.orderOfOperations.push(`WARN: ${msg}`);
    },
    error(msg: string) {
      this.orderOfOperations.push(`ERROR: ${msg}`);
    },
    orderOfOperations: [],
  };
  return logger;
}
