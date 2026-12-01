---
'@apollo/server-integration-testsuite': major
---

The test suite no longer depends on Jest. `defineIntegrationTestSuite` takes a third argument with the parts of your test runner that it uses (`describe`, `it`, `expect`, `beforeAll`, `afterAll`, `beforeEach`, `afterEach`, `fn`, and `spyOn`); pass them from `@jest/globals` (with `fn: jest.fn` and `spyOn: jest.spyOn`) or from `vitest` (with `vi.fn` and `vi.spyOn`). The `jest` and `@jest/globals` peer dependencies are gone.
