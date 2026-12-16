---
'@dxos/types': minor
'@dxos/plugin-transcription': minor
'@dxos/react-ui-transcription': minor
---

Transcripts show annotations that a pipeline appends to their feed as `ContentBlock.Annotation` messages: each resolved span becomes an object chip led by the object's type icon, and each unresolved one is emphasized. Updating several transcript messages at once, or a message whose text spans several lines, no longer duplicates or drops lines.
