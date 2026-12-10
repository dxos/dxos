---
'@dxos/pipeline-email': minor
---

`InboxStage` adds stages a pipeline script runs over a mailbox's new messages: `contacts`, `summaries` and `tasks`, each of which skips its own earlier work before calling the model and calls it at most once per new message, plus `correspondents`, `threads` and `summarizedMessages` for the context they read. The Pipeline skill now has per-item work read through `Source.feed` instead of the whole feed, points mail pipelines at these stages with an `inbox-digest` example, and TestPipeline takes `fromStart` to read every item again after a fix. The Inbox skill's recipes give these stages instead of code to paste.
