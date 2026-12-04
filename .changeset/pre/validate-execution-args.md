---
'@apollo/server': patch
---

The "Too many errors processing variables" error that GraphQL.js produces when a request exceeds `executionOptions.maxCoercionErrors` now has the error code `BAD_USER_INPUT` (and a 400 status) instead of `INTERNAL_SERVER_ERROR`, like other variable coercion errors.
