---
'@apollo/server': patch
'@apollo/server-integration-testsuite': patch
---

Treat an empty `operationName`, `variables` or `extensions` search parameter in a `GET` request as not specified, as the GraphQL over HTTP specification requires. Previously, the request failed with a 400.
