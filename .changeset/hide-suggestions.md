---
'@apollo/server': major
---

The `hideSchemaDetailsFromClientErrors` constructor option is removed, because GraphQL.js 17 now supports the same functionality natively. Replace `new ApolloServer({ hideSchemaDetailsFromClientErrors: true })` with `new ApolloServer({validationOptions: { hideSuggestions: true }})`. Apollo Server will forward this flag to the GraphQL.js execution phase as well, so it now covers **all** "Did you mean ...?" suggestions GraphQL.js generates: previously `hideSchemaDetailsFromClientErrors` only removed suggestions from validation errors (for example, a query selecting an unknown field), but `hideSuggestions` also removes them from variable coercion errors (#8086), for example a misspelled input object field or enum value provided via variables.
