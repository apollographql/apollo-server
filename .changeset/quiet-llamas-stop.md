---
'@apollo/server': patch
---

Fix a bug where a call to `server.stop()` made while another `stop()` call was still in progress would never resolve if the first call succeeded.
