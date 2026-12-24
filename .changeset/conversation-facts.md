---
'@dxos/plugin-brain': minor
'@dxos/pipeline-conversation': minor
---

Chats and email threads have a Facts companion that shows what was said in them. Turn it on per chat or mailbox and new messages are read in the background; editing a message replaces its facts and deleting it forgets them. `runFactPipeline` is replaced by `analyze` in `@dxos/pipeline-conversation`, so the first Analyze of a mailbox after this upgrade reads it again.

A chat input grows to five lines and then scrolls; `maxLines` on `ChatComposer` and `ChatEditor` sets another limit.
