# Apollo Server Integration Testsuite

This package serves as a set of tests for Apollo Server integration
authors. Any Node package which functions as the HTTP (or HTTP framework)
binding and Apollo Server can run these tests to ensure parity with built-in
"standalone" implementation.

> Note: this package is only intended for integration _authors_. If your project
> _runs_ an Apollo Server instance, you probably shouldn't use this.

The version of this package will be published in lockstep with Apollo Server, so
choose the same version of this package as the version of Apollo Server which
you intend to support. The expected configuration for an integration should
follow the pattern:

```json
{
  "name": "my-server-integration",
  "devDependencies": {
    "@apollo/server": "5.0.0",
    "@apollo/server-integration-testsuite": "5.0.0"
  },
  "peerDependencies": {
    "@apollo/server": "^4.0.0 || ^5.0.0"
  }
}
```

In the example above, the `peerDependencies` allow your configuration to be used
with the full range of Apollo Server v4 - v5 packages. The `devDependencies` which
your integration is built and tested against should stay up-to-date with the
latest version of Apollo Server, and the server and testsuite packages should be
in lockstep with each other.

This package imposes dependency requirements on your project, however it should
only require they be installed as `devDependencies`:
* `@apollo/server`'s version must match the version of the test suite.
* The test suite does not depend on a particular test runner: you pass the
  pieces of your runner that it uses (`describe`, `it`, `expect`, the four
  hooks, and a mock-function factory) as its third argument. Jest and Vitest
  both work as-is; see below.
* `graphql` must be installed in your project in `peerDependencies` and your
  version range should match that of `@apollo/server`. The test suite package's
  `graphql` dependency will match that of Apollo Server's.

## Usage

Call `defineIntegrationTestSuite` from a test file, passing a function that
starts an `ApolloServer` with your integration and returns its URL, any options
the suite needs to know about your integration, and the parts of your test
runner that the suite uses.

With Jest:

```ts
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { defineIntegrationTestSuite } from '@apollo/server-integration-testsuite';

defineIntegrationTestSuite(
  async (serverOptions, testOptions) => {
    // Start an ApolloServer with your integration and return { server, url }.
  },
  {},
  {
    describe,
    it,
    expect,
    beforeAll,
    afterAll,
    beforeEach,
    afterEach,
    fn: jest.fn,
    spyOn: jest.spyOn,
  },
);
```

With Vitest, import the same names from `vitest` and pass `fn: vi.fn` and
`spyOn: vi.spyOn`.
