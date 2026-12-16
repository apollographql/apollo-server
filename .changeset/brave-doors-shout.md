---
'@apollo/server': patch
---

`new ApolloServer()` now throws if it is passed the `hideSchemaDetailsFromClientErrors` option, which was removed in Apollo Server 6 in favor of `validationOptions: { hideSuggestions: true }`.
