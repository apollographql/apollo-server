---
'@apollo/server': patch
---

The end hooks returned from the `parsingDidStart` and `validationDidStart` plugin hooks are now awaited again, as they were before Apollo Server 4. A rejection from one of these hooks now fails the request instead of being an unhandled promise rejection.
