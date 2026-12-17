---
'@apollo/server': patch
---

An error thrown by a plugin's `willResolveField` end hook is now logged with the server's logger instead of becoming an unhandled promise rejection (for fields with asynchronous resolvers) or a field error (for fields with synchronous resolvers).
