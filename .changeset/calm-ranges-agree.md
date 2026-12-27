---
'@apollo/server': patch
'@apollo/server-integration-testsuite': patch
---

Operations that use `@defer` or `@stream` now work for any client whose `accept` header lists `multipart/mixed; incrementalSpec=v0.2`, even if it gives another media range such as `*/*` a higher weight. Previously, Apollo Server responded to `accept: */*, multipart/mixed; incrementalSpec=v0.2; q=0.5` with a 406.
