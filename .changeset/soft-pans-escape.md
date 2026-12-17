---
'@apollo/server': patch
---

The embedded Explorer and Sandbox landing pages now escape every `<`, `>`, `&` and `'` in their configuration, not just the first occurrence of each.
