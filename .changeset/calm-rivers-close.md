---
'@apollo/server': patch
---

When a plugin's `willSendSubsequentPayload` or `didEncounterSubsequentErrors` hook throws while an incremental delivery response is being written, Apollo Server now closes the operation's `@stream` sources and pending deferred work before the error propagates, instead of leaving them open.

Similarly, the subscription callback plugin now logs rather than crashes the process when closing a subscription's source fails, or when a `complete` request for a subscription that failed to start cannot be delivered to the router after retries.

An operation in a batched HTTP request whose response would be incremental (because it uses `@defer` or `@stream`) is now rejected with a 400 error rather than an internal error, and its `@stream` sources are closed rather than left suspended.
