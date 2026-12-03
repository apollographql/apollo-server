---
'@apollo/server-integration-testsuite': major
---

The integration test suite no longer depends on Jest, and the `jest` and `@jest/globals` peer dependencies are gone. Instead, `defineIntegrationTestSuite` now takes a "test runner" as its first argument, which is an object that defines a few functions like `describe` and `it`. You can pass the `@jest/globals` or `vitest` module objects as test runners for Jest or Vitest, pass `new NodeTestRunner()` (exported here) to work with Node's built-in `node --test`, or define your own runner.
