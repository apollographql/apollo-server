---
'@apollo/server': patch
'@apollo/server-integration-testsuite': patch
---

Calling `return()` on a chunked response body's `asyncIterator` before reading from it now closes the operation's `@stream` sources. This is what an integration that can't send streaming responses should do with a chunked body before responding with its own error, and the integration test suite now checks for it when given `noIncrementalDelivery: true`.
