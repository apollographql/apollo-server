---
title: Operation Request Format
description: How to send requests to Apollo Server over HTTP
---

> Check out this post from the Apollo blog: [Making GraphQL Requests using HTTP Methods](https://www.apollographql.com/blog/graphql/basics/making-graphql-requests-using-http-methods/).

By default, almost every GraphQL IDE and client library takes care of sending operations in a format that Apollo Server supports. This article describes that format, which is also described on [graphql.org](https://graphql.org/learn/serving-over-http/) and in [this preliminary spec](https://github.com/graphql/graphql-over-http).

Apollo Server accepts queries and mutations sent as `POST` requests. It also accepts queries sent as `GET` requests.

## POST requests

Apollo Server accepts `POST` requests with a JSON body. A valid request contains a `query` field, along with optional `variables`, `extensions`, and an `operationName` (clarifying which `query` to run if the request contains multiple possible operations). You must specify a `Content-Type` HTTP header with type `application/json`.

Let's say we want to execute the following query:

```graphql
query GetBestSellers($category: ProductCategory) {
  bestSellers(category: $category) {
    title
  }
}
```

Here's an example of a valid POST request body for that query:

```json
{
  "query": "query GetBestSellers($category: ProductCategory){bestSellers(category: $category){title}}",
  "operationName": "GetBestSellers",
  "variables": { "category": "BOOKS" }
}
```

Note that `operationName` _isn't_ required for this particular request body, because `query` includes only one operation definition.

You can execute this query against an Apollo-hosted example server right now with the following `curl` command:

```sh
curl --request POST \
  -H 'Content-Type: application/json' \
  --data '{"query":"query GetBestSellers($category: ProductCategory){bestSellers(category: $category){title}}", "operationName":"GetBestSellers", "variables":{"category":"BOOKS"}}' \
  https://rover.apollo.dev/quickstart/products/graphql
```

> Apollo Server's default production landing page provides a `curl` command you can use to execute a test query on your own server:
>
> <img class="screenshot" src="../images/as-landing-page-production.jpg" width="500" />

### Batching

By default, Apollo Server [doesn't support batching HTTP requests](../api/apollo-server#allowbatchedhttprequests). To enable HTTP batching, you must explicitly pass `allowBatchedHttpRequests: true` to the `ApolloServer` constructor.

If you have enabled HTTP batching, you can send a batch of queries in a single `POST` request by providing a JSON-encoded array of query objects, like so:

```json
[
  {
    "query": "query { testString }"
  },
  {
    "query": "query AnotherQuery { test(who: \"you\" ) }"
  }
]
```

If you send a batched request, Apollo Server responds with a corresponding array of GraphQL responses.

> Note: If multiple operations in a request try to set the same HTTP response header ([via error extensions or plugins](../data/errors#setting-http-status-code-and-headers)), the value from the operation that sets it last takes precedence. Operations in a batch run in parallel, so their order in the array doesn't guarantee which value is used.

## GET requests

Apollo Server also accepts `GET` requests for queries (but not mutations). With a `GET` request, query details (`query`, `operationName`, `variables`) are provided as URL query parameters. The `variables` option is a URL-escaped JSON object.

> Sending queries as `GET` requests can help with [CDN caching](../performance/caching/#caching-with-a-cdn).

Here's the same query from [POST requests](#post-requests) formatted for a `curl` `GET` request:

```sh
curl --request GET \
  https://rover.apollo.dev/quickstart/products/graphql?query=query%20GetBestSellers%28%24category%3A%20ProductCategory%29%7BbestSellers%28category%3A%20%24category%29%7Btitle%7D%7D&operationName=GetBestSellers&variables=%7B%22category%22%3A%22BOOKS%22%7D
```

Unlike with `POST` requests, `GET` requests do not require a `Content-Type` header: this header describes the request's body's type, and `GET` requests do not have a body. For historical reasons, Apollo Server allows `GET` requests with a `Content-Type` header of `application/json` (with optional parameters such as `; charset=utf-8`); any other value is rejected with a 415 status code.

Additionally, if you have Apollo Server's default [CSRF prevention](../security/cors#preventing-cross-site-request-forgery-csrf) feature enabled, `GET` requests that don't contain a `Content-Type` header must contain one of the following:

- A non-empty `X-Apollo-Operation-Name` header
- A non-empty `Apollo-Require-Preflight` header

For more details, see [the CSRF prevention documentation](../security/cors#preventing-cross-site-request-forgery-csrf).

## Incremental delivery (experimental)

Incremental delivery is a [Stage 1: Proposal](https://github.com/graphql/graphql-spec/pull/1110) to the GraphQL specification which adds `@defer` and `@stream` executable directives. These directives allow clients to specify that parts of an operation can be sent after an initial response, so that slower fields do not delay all other fields. The `graphql` library (also known as `graphql-js`) upon which Apollo Server is built implements incremental delivery as an experimental feature starting with version 17, and Apollo Server can execute these incremental delivery directives and provide streaming [`multipart/mixed`](https://github.com/graphql/graphql-over-http/blob/main/rfcs/IncrementalDelivery.md) responses.

<Note>

There are two incremental delivery response formats. The current format is the one described in this section; clients request it with an `accept` header of `multipart/mixed; incrementalSpec=v0.2`. There is also an older format, produced by earlier pre-release versions of `graphql` v17, which clients request with `multipart/mixed; deferSpec=20220824`. Which formats (and which versions of `graphql`) are supported differs between Apollo Server major versions:

- Apollo Server 6 works with released versions of `graphql` v17 and serves only the current (`incrementalSpec=v0.2`) format.
- Apollo Server 5.1 and later require the pre-release `graphql@17.0.0-alpha.9` and serve the current format. Apollo Server 5 (starting with v5.2.0) can additionally serve the older (`deferSpec=20220824`) format.
- Apollo Server 4 and Apollo Server 5.0 require the pre-release `graphql@17.0.0-alpha.2` and serve only the older format.

The rest of this section describes Apollo Server 6. The details that differ in Apollo Server 4 and 5 are covered [below](#incremental-delivery-in-apollo-server-4-and-5).

</Note>

Support for incremental delivery in `graphql` version 17 is [opt-in](https://github.com/robrichard/defer-stream-wg/discussions/12), meaning the directives are not defined by default. In order to use `@defer` or `@stream`, you must provide the appropriate definition(s) in your SDL. The definitions below can be pasted into your schema as-is:

```graphql
directive @defer(if: Boolean, label: String) on FRAGMENT_SPREAD | INLINE_FRAGMENT
directive @stream(if: Boolean, label: String, initialCount: Int = 0) on FIELD
```

If you are creating the schema object yourself, the appropriate directive(s) must be provided to the schema constructor like so:
```typescript
import {
  GraphQLSchema,
  GraphQLDeferDirective,
  GraphQLStreamDirective,
  specifiedDirectives,
} from 'graphql';

const schema = new GraphQLSchema({
  query,
  directives: [
    ...specifiedDirectives,
    GraphQLDeferDirective,
    GraphQLStreamDirective,
  ],
});
```

Clients sending operations with incremental delivery directives need to explicitly indicate that they are expecting to receive `multipart/mixed` responses in an `accept` header. Moreover, because incremental delivery has not yet been finalized in the GraphQL spec and may change before the final version, they need to specify that they expect the particular response format that Apollo Server produces today via an `incrementalSpec` parameter. Specifically, clients prepared to accept incremental delivery responses should send an `accept` header like `multipart/mixed; incrementalSpec=v0.2`. Note that this header implies that *only* multipart responses should be accepted; typically, clients will send an accept header like `multipart/mixed; incrementalSpec=v0.2, application/json` indicating that either multipart or single-part responses are acceptable.

The response format is described by the [Apollo incremental delivery specification v0.2](https://specs.apollo.dev/incremental/v0.2/), and matches the format produced by `graphql`'s `experimentalExecuteIncrementally`. If an operation uses `@defer` or `@stream` but the client does not send a matching `accept` header (including clients that ask for the older `deferSpec=20220824` format), Apollo Server responds with a `406 Not Acceptable` error.

You cannot combine [batching](#batching) with incremental delivery in the same request.

### Incremental delivery in Apollo Server 4 and 5

Apollo Server 4 and 5 predate the release of `graphql` v17, so they only support incremental delivery when a specific pre-release of `graphql` is installed, and they check the installed version precisely:

- Apollo Server 4 and Apollo Server 5.0 require `graphql@17.0.0-alpha.2`. They serve only the older response format, which clients request with `accept: multipart/mixed; deferSpec=20220824`.
- Apollo Server 5.1 and later require `graphql@17.0.0-alpha.9` and serve the `incrementalSpec=v0.2` format described above; the `deferSpec=20220824` format is rejected with a `406` unless you enable the legacy protocol as described next.

Everything else above (defining the directives in your schema, the `accept` header, the `406` for clients that do not send one) applies to those versions too.

<MinVersion version="5.2.0">

#### Supporting the legacy protocol in Apollo Server 5

</MinVersion>

Clients may request the legacy incremental delivery protocol by specifying an `accept` header with a value of `multipart/mixed; deferSpec=20220824`. Apollo Server does not support the legacy incremental delivery protocol by default and an error will be returned to the client.

In Apollo Server 5 (starting with v5.2.0), you may choose to support the legacy incremental delivery protocol by installing the [`@yaacovcr/transform` package](https://github.com/yaacovCR/transform) which provides the needed utilities to format the incremental result using the legacy protocol.

```sh
npm install @yaacovcr/transform
```

You will then need to configure Apollo Server with the `legacyExperimentalExecuteIncrementally` option in order to provide support for the legacy incremental format. A server configured this way serves both formats, choosing per request based on the client's `accept` header.

```ts
import { legacyExecuteIncrementally } from '@yaacovcr/transform';

const server = new ApolloServer({
  // ...
  legacyExperimentalExecuteIncrementally: legacyExecuteIncrementally
})
```

<Note>

Apollo Server 6 does not support the legacy protocol and does not have the `legacyExperimentalExecuteIncrementally` option. If you need this in Apollo Server 6, [let us know](https://github.com/apollographql/apollo-server/issues): we can consider re-enabling it in a later v6 release if there is demand. See the [migration guide](../migration#incremental-delivery-support) for a suggested path off the legacy protocol.

</Note>
