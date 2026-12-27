---
'@apollo/server': patch
'@apollo/server-integration-testsuite': patch
---

When a request fails with an error status and its `Accept` header doesn't allow a JSON response, keep the original status and errors instead of replacing them with a 406. For example, a mutation sent with `GET` now always gets a 405.
