---
'@apollo/server': patch
'@apollo/server-integration-testsuite': patch
---

An empty `operationName`, `variables` or `extensions` search parameter in a `GET` request is now treated as if it was not specified, as the GraphQL over HTTP specification requires. Previously such a request was rejected with a 400. An empty `query` next to a `persistedQuery` extension is now treated the same way.
