---
'@apollo/server': patch
---

When a plugin's `willSendSubsequentPayload` or `didEncounterSubsequentErrors` hook throws while an incremental delivery response is being written, Apollo Server now closes the operation's `@stream` sources and pending deferred work before the error propagates, instead of leaving them open.
