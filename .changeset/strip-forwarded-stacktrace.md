---
'@apollo/server': patch
---

When `includeStacktraceInErrorResponses` is false, remove any `extensions.stacktrace` already present on an error (for example, one forwarded from a subgraph by a gateway) instead of passing it through to clients. A `formatError` hook can still add it back. Fixes #7608.
