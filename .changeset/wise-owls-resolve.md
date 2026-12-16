---
'@apollo/server': patch
---

Fix bug where the `fieldResolver` option would not always work if an installed plugin sometimes intercepts the `willResolveField` event and sometimes doesn't.
