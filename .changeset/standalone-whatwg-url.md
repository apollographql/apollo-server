---
'@apollo/server': patch
---

`startStandaloneServer` no longer uses Node's deprecated `url.parse()` to read the query string of incoming requests, so Node 24 no longer prints a `DEP0169` deprecation warning when the server handles its first request. The request target is now parsed with the WHATWG `URL` API; targets that cannot be parsed still receive a 400 response.
