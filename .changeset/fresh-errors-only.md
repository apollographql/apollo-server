---
'@apollo/server': patch
'@apollo/server-integration-testsuite': patch
---

Send `Cache-Control: no-store` with errors that happen before Apollo Server starts to process an operation, such as an invalid request or a failed `context` function. Previously, these responses had no `Cache-Control` header. An error that sets its own `Cache-Control` header keeps it.
