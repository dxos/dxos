---
'@dxos/assistant': minor
'@dxos/plugin-calls': minor
---

Plugins can add items to a call's menu through `CallsCapabilities.CallMenu`; the meeting plugin uses it for Start/Stop transcription, and `MeetingOperation.SetTranscription` takes the call's room to activate its meeting. Transcript mentions are linked through `@dxos/pipeline-transcription`'s entity lookup; the proper-noun extraction and `findReferences` are removed from `@dxos/assistant/Extraction` (breaking).
