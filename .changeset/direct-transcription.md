---
'@dxos/echo': minor
'@dxos/plugin-document': minor
---

Chat voice input, dictation and transcript recording stream straight to a speech model and show words as they are spoken, without joining a call. `@dxos/ai` adds `TranscriptionService` and `TranscriptionModel`, and the new `transcribeFile` operation turns an audio file into a transcript. Requires an EDGE that serves `/ai/v1/transcribe`.
