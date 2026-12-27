---
'@dxos/echo': minor
'@dxos/plugin-document': minor
---

Chat voice input, dictation and transcript recording stream straight to a speech model and show words as they are spoken, without joining a call. `@dxos/ai` adds `TranscriptionService` and `TranscriptionModel`, and the new `transcribeFile` operation turns an audio file into a transcript. Requires an EDGE that serves `/ai/v1/transcribe`.

A transcript is a data type of its own: its feed holds `Transcript.TranscriptEntry` objects (utterances, gaps and annotations) instead of `Message`s, and `Transcript.toLines` folds them into what to show. Transcripts recorded before this are not shown and are not migrated. `ContentBlock.Annotation` and `ContentBlock.Candidate` are removed. Meeting transcripts need an EDGE built from this version.

`@dxos/edge-client` no longer forwards a caller's `content-length` on AI requests, which made them fail outside browsers.
