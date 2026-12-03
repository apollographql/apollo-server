# Apollo Server Integration Testsuite

This package is the test suite that Apollo Server integration authors run to
check that their integration behaves like Apollo Server's built-in standalone
server. Any Node package that binds Apollo Server to an HTTP framework can run
it.

> Note: this package is only intended for integration _authors_. If your project
> _runs_ an Apollo Server instance, you probably shouldn't use this.

The suite does not depend on any test runner: you hand it the `describe`,
`it` and hook functions of the runner you use (Jest, Vitest, or Node's
built-in `node:test`).

The version of this package is published in lockstep with Apollo Server, so
choose the same version of this package as the version of Apollo Server which
your integration is built and tested against. The expected configuration for
an integration should follow the pattern:

```json
{
  "name": "my-server-integration",
  "devDependencies": {
    "@apollo/server": "6.0.0",
    "@apollo/server-integration-testsuite": "6.0.0"
  },
  "peerDependencies": {
    "@apollo/server": "^5.0.0 || ^6.0.0"
  }
}
```

In the example above, the `peerDependencies` allow your integration to be used
with Apollo Server v5 and v6. The `devDependencies` which your integration is
built and tested against should stay up-to-date with the latest version of
Apollo Server, and the server and testsuite packages should be in lockstep
with each other. To test against two majors, run the suite twice in CI: once
with the normal install, and once after installing the other major's
`@apollo/server`, `@apollo/server-integration-testsuite` and `graphql` with
`npm i --no-save`.

This package has a few requirements for your project's dependencies, though
they only need to be `devDependencies`:

- `@apollo/server`'s version must match the version of the test suite.
- `graphql` must be installed in your project in `peerDependencies` and your
  version range should match `@apollo/server`'s. The test suite package's own
  `graphql` dependency matches Apollo Server's.

## Usage

Write a function that starts an `ApolloServer` with your integration and
returns the server and its URL. The suite calls it once per test with the
server options that test needs.

```ts
import type { CreateServerForIntegrationTests } from '@apollo/server-integration-testsuite';

const createServer: CreateServerForIntegrationTests = async (
  serverOptions,
  testOptions,
) => {
  // Start an ApolloServer with your integration, passing
  // `testOptions?.context` through as the context function, and return
  // { server, url } (plus an optional `extraCleanup` function).
};
```

Then define the suite in a test file, passing your runner's `describe`, `it`,
`beforeAll`, `afterAll`, `beforeEach` and `afterEach`. The `@jest/globals` and
`vitest` modules have exactly that shape, so the module itself will do:

```ts
import * as jestGlobals from '@jest/globals';
import { defineIntegrationTestSuite } from '@apollo/server-integration-testsuite';

defineIntegrationTestSuite(jestGlobals, createServer);
```

(Don't name that import `jest`: Jest already defines a `jest` global in every
test file.)

```ts
import * as vitest from 'vitest';
import { defineIntegrationTestSuite } from '@apollo/server-integration-testsuite';

defineIntegrationTestSuite(vitest, createServer);
```

With Node's built-in test runner (`node --test`), use the runner this package
exports:

```ts
import {
  defineIntegrationTestSuite,
  NodeTestRunner,
} from '@apollo/server-integration-testsuite';

defineIntegrationTestSuite(new NodeTestRunner(), createServer);
```

The options object (the third argument) tells the suite about your
integration:

- `serverIsStartedInBackground`: your integration starts the server in the
  background (serverless integrations), which changes what some tests expect.
- `noIncrementalDelivery`: your integration cannot stream responses, so the
  incremental delivery tests are skipped.

Every server the suite starts is given `nodeEnv: 'test'`, so Apollo Server's
test-environment defaults apply whatever your `NODE_ENV` is.

## Dependencies

Assertions use the standalone [`expect`](https://www.npmjs.com/package/expect)
package and mock functions use
[`jest-mock`](https://www.npmjs.com/package/jest-mock). Both are plain
libraries published by the Jest project; neither needs Jest to run.
