---
'@dxos/plugin-brain': minor
'@dxos/pipeline-conversation': minor
---

The Facts companion now works on chats and email threads. Turn it on per chat or mailbox and new messages are read for facts as they arrive; editing a message replaces its facts, deleting it forgets them, and picking a fact scrolls to the message it came from. `analyze` in `@dxos/pipeline-conversation` replaces `runFactPipeline`, so the first Analyze of a mailbox reads its messages again. Chat inputs grow to five lines and then scroll (`maxLines`), and the JSON viewer's filter has a plain border until it is focused.
