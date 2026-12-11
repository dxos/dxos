---
'@dxos/types': minor
'@dxos/plugin-transcription': minor
---

Transcripts show annotations that a pipeline appends to their feed.

- **`ContentBlock.Annotation`.** A new content block, tagged `annotation`, marks a span of a block in another message of the same feed. It holds the message id, the block index, the start and end offsets in the block's `text`, the quoted text, a kind (`noun` or `proper-noun`) and, when resolved, a reference to the object the span names. A pipeline can then annotate a transcript by appending messages, without changing the transcript's blocks.
- **Folded into the transcript.** `@dxos/react-ui-transcription` exports `foldAnnotations` and `markupAnnotations`. The transcript article drops annotation messages and shows each resolved span as an object link, which the editor draws as a chip, and each unresolved span in emphasis. A span whose quote no longer matches its block is left as plain text. `useFeedModelAdapter` re-renders a message it already shows when the message renders differently, for example after an annotation arrives.
