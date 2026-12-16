---
'@apollo/server': patch
---

Require `body-parser` v2.4.0 or newer, so that `body-parser` and `@apollo/server` both depend on the same major version of `content-type` (v2) when parsing request `Content-Type` headers.
