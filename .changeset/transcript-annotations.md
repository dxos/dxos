---
'@dxos/types': minor
'@dxos/plugin-transcription': minor
'@dxos/react-ui-transcription': minor
---

Transcripts show annotations that a pipeline appends to their feed.

- **`ContentBlock.Annotation`.** A new content block, tagged `annotation`, marks a span of a block in another message of the same feed. It holds a reference to the message, the block index, the start and end offsets in the block's `text`, the quoted text, a kind (`noun` or `proper-noun`) and, when resolved, a reference to the object the span names. A pipeline can then annotate a transcript by appending messages, without changing the transcript's blocks.
- **Folded into the transcript.** `@dxos/react-ui-transcription` exports `foldAnnotations` and `markupAnnotations`. The transcript article drops annotation messages and shows each resolved span as an object link, which the editor draws as a chip, and each unresolved span in emphasis. A span whose quote no longer matches its block is left as plain text. `useFeedModelAdapter` re-renders a message it already shows when the message renders differently, for example after an annotation arrives.
- **Chips show the object's type.** `Transcription` resolves each linked object in the transcript's database, so each chip leads with the object's type icon, such as a person or an organization.
- **Batched updates render correctly.** `TranscriptModel.sync` keeps each message's line count current while it applies a batch of changes, and `EditorChunkDocument` ends each line it inserts with a newline. Before, an update in the middle of the transcript merged into the next line, and updating several messages at once left duplicate lines.
