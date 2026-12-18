---
'@apollo/server-integration-testsuite': patch
---

The integration test suite now also checks that an integration only executes a `POST` whose content-type is `application/json` (not one of the CORS-safelisted types, not a missing content-type, and not other types either), accepts `application/json` with a charset parameter, handles IPv6-literal and empty `host` headers, decodes `GET` query parameters exactly once, and closes `@stream` sources when the client disconnects mid-response.
