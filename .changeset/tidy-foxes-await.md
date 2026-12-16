---
'@apollo/server': patch
---

The end hooks returned from the `parsingDidStart` and `validationDidStart` plugin hooks are now awaited (fixing a regression from Apollo Server v4.0.0). A rejection from one of these hooks now fails the request instead of causing an unhandled promise rejection. They still run in parallel.
