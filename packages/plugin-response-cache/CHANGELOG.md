# @apollo/server-plugin-response-cache

## 6.0.0

### Major Changes

- [#8272](https://github.com/apollographql/apollo-server/pull/8272) [`66bd442`](https://github.com/apollographql/apollo-server/commit/66bd44238e2745c20f846c86abe4f9327114bfc5) Thanks [@glasser](https://github.com/glasser)! - Previously, this published package contained copies compiled both as ECMAScript modules (ESM) and as CommonJS. It is now published only as ESM, without a CommonJS build. All supported versions of Node.js allow you to `require()` ESM code from CommonJS code.
  
  Even though Node.js's own module loader should be able to use this module from CommonJS code without configuration changes, other ways of running code might need small adjustments. Specifically, some configurations of Jest and TypeScript may need changes; see the migration guide for details.
  
  While Apollo Server v6.0.0 is ESM-only, it does not yet depend on any other ESM-only package at runtime. (This will make it easier to change our minds and return to publishing CommonJS builds if this change was premature.) However, we may choose to start depending on ESM-only packages in a future minor release.

- [#8246](https://github.com/apollographql/apollo-server/pull/8246) [`89486b2`](https://github.com/apollographql/apollo-server/commit/89486b20b528db5c4dee9af2b84aa72bd7a70248) Thanks [@glasser](https://github.com/glasser)! - Require GraphQL.js v17. The `graphql` peer dependency is now `^17.1.0`; Apollo Server 6 does not support GraphQL.js v16 (nor does it support pre-release versions of GraphQL.js v17, as Apollo Server 5 did experimentally). Before upgrading, read the [GraphQL.js v16 to v17 upgrade guide](https://www.graphql-js.org/upgrade-guides/v16-v17/) for changes to GraphQL.js itself.
  
  Incremental delivery (`@defer` and `@stream`) now works natively without needing to install an alpha version of GraphQL.js. Clients must request incremental delivery with the `accept: multipart/mixed; incrementalSpec=v0.2` HTTP header.
  
  Other packages that peer-depend on `graphql` must also accept v17; in particular, use `@apollo/gateway` v2.14.5 or later and `@apollo/subgraph` v2.16.0 or later.

- [#8244](https://github.com/apollographql/apollo-server/pull/8244) [`0976350`](https://github.com/apollographql/apollo-server/commit/0976350229ef6bf362b9b80bdc69831e345ae4ec) Thanks [@glasser](https://github.com/glasser)! - Drop support for Node.js v20, which reached end-of-life on April 30, 2026. Apollo Server 6 requires Node.js v22.18.0 or later (`engines.node: ">=22.18"`).
  
  Apollo Server 6 also adopts a new policy for Node.js support: once a Node.js major version reaches end-of-life, Apollo Server may drop support for it with a minor release rather than a major release. Such a change will be called out in the changelog. This policy only applies to Node.js versions, not other dependencies.
  
  Apollo Server is now compiled with TypeScript's `es2024` target and lib (every supported Node.js version implements ES2024).

## 6.0.0-alpha.0

### Major Changes

- [#8272](https://github.com/apollographql/apollo-server/pull/8272) [`66bd442`](https://github.com/apollographql/apollo-server/commit/66bd44238e2745c20f846c86abe4f9327114bfc5) Thanks [@glasser](https://github.com/glasser)! - Previously, this published package contained copies compiled both as ECMAScript modules (ESM) and as CommonJS. It is now published only as ESM, without a CommonJS build. All supported versions of Node.js allow you to `require()` ESM code from CommonJS code.
  
  Even though Node.js's own module loader should be able to use this module from CommonJS code without configuration changes, other ways of running code might need small adjustments. Specifically, some configurations of Jest and TypeScript may need changes; see the migration guide for details.
  
  While Apollo Server v6.0.0 is ESM-only, it does not yet depend on any other ESM-only package at runtime. (This will make it easier to change our minds and return to publishing CommonJS builds if this change was premature.) However, we may choose to start depending on ESM-only packages in a future minor release.

- [#8246](https://github.com/apollographql/apollo-server/pull/8246) [`89486b2`](https://github.com/apollographql/apollo-server/commit/89486b20b528db5c4dee9af2b84aa72bd7a70248) Thanks [@glasser](https://github.com/glasser)! - Require GraphQL.js v17. The `graphql` peer dependency is now `^17.1.0`; Apollo Server 6 does not support GraphQL.js v16 (nor does it support pre-release versions of GraphQL.js v17, as Apollo Server 5 did experimentally). Before upgrading, read the [GraphQL.js v16 to v17 upgrade guide](https://www.graphql-js.org/upgrade-guides/v16-v17/) for changes to GraphQL.js itself.
  
  Incremental delivery (`@defer` and `@stream`) now works natively without needing to install an alpha version of GraphQL.js. Clients must request incremental delivery with the `accept: multipart/mixed; incrementalSpec=v0.2` HTTP header.
  
  Other packages that peer-depend on `graphql` must also accept v17; in particular, use `@apollo/gateway` v2.14.5 or later and `@apollo/subgraph` v2.16.0 or later.

- [#8244](https://github.com/apollographql/apollo-server/pull/8244) [`0976350`](https://github.com/apollographql/apollo-server/commit/0976350229ef6bf362b9b80bdc69831e345ae4ec) Thanks [@glasser](https://github.com/glasser)! - Drop support for Node.js v20, which reached end-of-life on April 30, 2026. Apollo Server 6 requires Node.js v22.18.0 or later (`engines.node: ">=22.18"`).
  
  Apollo Server 6 also adopts a new policy for Node.js support: once a Node.js major version reaches end-of-life, Apollo Server may drop support for it with a minor release rather than a major release. Such a change will be called out in the changelog. This policy only applies to Node.js versions, not other dependencies.
  
  Apollo Server is now compiled with TypeScript's `es2024` target and lib (every supported Node.js version implements ES2024).

### Patch Changes

- Updated dependencies [[`7bafc03`](https://github.com/apollographql/apollo-server/commit/7bafc034fd6b3ea60493d34708a618957039d4ec), [`c74f669`](https://github.com/apollographql/apollo-server/commit/c74f669e5899f47ae5a1e3bdea52a8fe655c259f), [`3eb55bd`](https://github.com/apollographql/apollo-server/commit/3eb55bdac0982fdfabcd5e8627644c348d8c79e6), [`66bd442`](https://github.com/apollographql/apollo-server/commit/66bd44238e2745c20f846c86abe4f9327114bfc5), [`89486b2`](https://github.com/apollographql/apollo-server/commit/89486b20b528db5c4dee9af2b84aa72bd7a70248), [`b9b39e6`](https://github.com/apollographql/apollo-server/commit/b9b39e6885cc0105b4309f9b3d1af69fa34dd244), [`39fe133`](https://github.com/apollographql/apollo-server/commit/39fe13390de0558ed68292770b3ed01283f0d852), [`069d645`](https://github.com/apollographql/apollo-server/commit/069d645e4d6d530c03ac5c4f2e552215280bfb03), [`0976350`](https://github.com/apollographql/apollo-server/commit/0976350229ef6bf362b9b80bdc69831e345ae4ec), [`6b2509d`](https://github.com/apollographql/apollo-server/commit/6b2509dce2aad604ebfbcf059216e625d4864043)]:
  - @apollo/server@6.0.0-alpha.0

## 5.0.0

### Major Changes

- Drop support for Node.JS v14, v16, and v20.

### Patch Changes

- [#8076](https://github.com/apollographql/apollo-server/pull/8076) [`5b26558`](https://github.com/apollographql/apollo-server/commit/5b265580922c53aac8131472ba3dcef77a58b3d6) Thanks [@valters](https://github.com/valters)! - Fix some error logs to properly call `logger.error` or `logger.warn` with `this` set. This fixes errors or crashes from logger implementations that expect `this` to be set properly in their methods.

- Updated dependencies [[`5b26558`](https://github.com/apollographql/apollo-server/commit/5b265580922c53aac8131472ba3dcef77a58b3d6), [`100233a`](https://github.com/apollographql/apollo-server/commit/100233a6e015e1a63b7f8a4bcff7290da55750da), [`100233a`](https://github.com/apollographql/apollo-server/commit/100233a6e015e1a63b7f8a4bcff7290da55750da), [`100233a`](https://github.com/apollographql/apollo-server/commit/100233a6e015e1a63b7f8a4bcff7290da55750da), [`100233a`](https://github.com/apollographql/apollo-server/commit/100233a6e015e1a63b7f8a4bcff7290da55750da)]:
  - @apollo/server@5.0.0

## 4.1.4

### Patch Changes

- [#8010](https://github.com/apollographql/apollo-server/pull/8010) [`f4228e8`](https://github.com/apollographql/apollo-server/commit/f4228e88509b4cd2f50cf10bc6376d48488e03c1) Thanks [@glasser](https://github.com/glasser)! - Compatibility with Next.js Turbopack. Fixes #8004.

## 4.1.3

### Patch Changes

- [#7614](https://github.com/apollographql/apollo-server/pull/7614) [`4fadf3ddc`](https://github.com/apollographql/apollo-server/commit/4fadf3ddc9611e050dd0f08d51252ed9b0c0d9e1) Thanks [@Cellule](https://github.com/Cellule)! - Publish TypeScript typings for CommonJS modules output.

  This allows TypeScript projects that use CommonJS modules with
  `moduleResolution: "node16"` or
  `moduleResolution: "nodeNext"`
  to correctly resolves the typings of apollo's packages as CommonJS instead of ESM.

## 4.1.2

### Patch Changes

- [#7454](https://github.com/apollographql/apollo-server/pull/7454) [`f6e3ae021`](https://github.com/apollographql/apollo-server/commit/f6e3ae021417c3b54200f8d3fcf4366dc3518998) Thanks [@trevor-scheer](https://github.com/trevor-scheer)! - Start building packages with TS 5.x, which should have no effect for users

## 4.1.1

### Patch Changes

- [#7439](https://github.com/apollographql/apollo-server/pull/7439) [`4668f4594`](https://github.com/apollographql/apollo-server/commit/4668f4594d2a3775a3b52fae4e896ac8c607792a) Thanks [@Igloczek](https://github.com/Igloczek)! - Export types from response cache plugin

## 4.1.0

### Minor Changes

- [#7241](https://github.com/apollographql/apollo-server/pull/7241) [`d7e9b9759`](https://github.com/apollographql/apollo-server/commit/d7e9b97595b063f1e796ec4449850a16d19e8b18) Thanks [@glasser](https://github.com/glasser)! - If the cache you provide to the `cache` option is created with `PrefixingKeyValueCache.cacheDangerouslyDoesNotNeedPrefixesForIsolation` (new in `@apollo/utils.keyvaluecache@2.1.0`), the `fqc:` prefix will not be added to cache keys.

## 4.0.3

### Patch Changes

- [#7187](https://github.com/apollographql/apollo-server/pull/7187) [`3fd7b5f26`](https://github.com/apollographql/apollo-server/commit/3fd7b5f26144a02e711037b7058a8471e9648bc8) Thanks [@trevor-scheer](https://github.com/trevor-scheer)! - Update `@apollo/utils.keyvaluecache` dependency to the latest patch which correctly specifies its version of `lru-cache`.

## 4.0.2

### Patch Changes

- [#7170](https://github.com/apollographql/apollo-server/pull/7170) [`4ce738193`](https://github.com/apollographql/apollo-server/commit/4ce738193f8d073287c34f84c0346276ae2efc30) Thanks [@trevor-scheer](https://github.com/trevor-scheer)! - Update @apollo/utils packages to v2 (dropping node 12 support)

## 4.0.1

### Patch Changes

- [#7049](https://github.com/apollographql/apollo-server/pull/7049) [`3daee02c6`](https://github.com/apollographql/apollo-server/commit/3daee02c6a0fa34ea0e6f4f18b9a7308539021e3) Thanks [@glasser](https://github.com/glasser)! - Raise minimum `engines` requirement from Node.js v14.0.0 to v14.16.0. This is the minimum version of Node 14 supported by the `engines` requirement of `graphql@16.6.0`.

- Updated dependencies [[`3daee02c6`](https://github.com/apollographql/apollo-server/commit/3daee02c6a0fa34ea0e6f4f18b9a7308539021e3), [`3daee02c6`](https://github.com/apollographql/apollo-server/commit/3daee02c6a0fa34ea0e6f4f18b9a7308539021e3)]:
  - @apollo/server@4.0.1

## 4.0.0

Initial release of `@apollo/server-plugin-response-cache` with support for Apollo Server 4. The version of this plugin designed for Apollo Server 2 and 3 was named `apollo-server-plugin-response-cache`.
