---
'@apollo/server': patch
---

Fix a bug where `startStandaloneServer` could crash the Node process on a request whose target cannot be parsed as a URL; such requests now receive a 400 response. See [advisory GHSA-xf7q-mfv9-cvhx](https://github.com/apollographql/apollo-server/security/advisories/GHSA-xf7q-mfv9-cvhx) for more details.
