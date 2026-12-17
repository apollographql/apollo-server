---
'@apollo/server': patch
---

A request whose `extensions.persistedQuery.sha256Hash` is not a 64-character hexadecimal string is now rejected with a 400 `BAD_REQUEST` error instead of being looked up in the persisted query cache.
