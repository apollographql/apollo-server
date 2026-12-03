---
'@apollo/server': patch
---

`startStandaloneServer` now reads the query string of incoming requests with the WHATWG `URL` API instead of Node's deprecated `url.parse()` (DEP0169). Request targets that cannot be parsed still receive a 400 response.
