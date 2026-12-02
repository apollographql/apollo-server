---
'@apollo/server': minor
'@apollo/server-integration-testsuite': minor
---

Requests can now carry an `AbortSignal`. Web framework integrations can optionally include one in `HTTPGraphQLRequest`, and plugins can set or replace `requestContext.request.http.signal` in `requestDidStart` (for example, to combine the integration's signal with `AbortSignal.timeout()`). If a signal is present, Apollo Server checks it at several points while processing the request (such as before parsing, validation, and execution) and forwards it to GraphQL.js execution. Execution as a whole will stop early if the signal fires, and individual resolvers can access it via `info.getAbortSignal()` if they want to abort their own work. If the signal fires, requests will end with a new error code, `REQUEST_ABORTED` (for an incremental delivery response whose initial payload has already been sent, each still-pending deferred fragment or stream completes with that error).

`startStandaloneServer` provides an `AbortSignal` and fires it if the client disconnects before the response is finished.
