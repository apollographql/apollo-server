---
'@apollo/server': patch
---

`new ApolloServer()` now throws if it is passed the `hideSchemaDetailsFromClientErrors` option, which was removed in Apollo Server 6 in favor of `validationOptions: { hideSuggestions: true }`. Previously, a config that was not type-checked against the Apollo Server 6 types (JavaScript, or a TypeScript object that is not a literal where it meets the options type) would silently ignore the option.
