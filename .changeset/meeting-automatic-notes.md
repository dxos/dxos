---
'@dxos/plugin-meeting': minor
'@dxos/pipeline-transcription': patch
---

`MeetingPlugin.make` takes `defaultAutoTranscribe`, with which the first device in a call starts its transcription, and `defaultLiveSummary`, with which a transcribed meeting's summary is kept up to date while people speak. Both are off by default. The summary no longer takes web links or images the model adds, brings back notes a person cleared, joins action items of two people with one name, or skips lines whose edits did not fit.
