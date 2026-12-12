---
'@dxos/nlp': minor
'@dxos/plugin-meeting': minor
'@dxos/plugin-script': patch
'@dxos/edge-compute': patch
---
`@dxos/nlp/local` exports `parseTextLocal` and `localParser`, a part-of-speech tagger that runs on the device (wink-nlp's English model) and returns the same UPOS `Document` as `parseText`, without a model request. Scripts may import `@dxos/nlp/local`, in the app and on EDGE. It is an entry of its own so that consumers of `@dxos/nlp` do not bundle the model.

The meeting demo's noun routine takes a capitalized word as a name only when the tagger calls it a proper noun or it is written in capitals, so a greeting such as "Hello" is no longer linked to a person whose name it resembles.

`@dxos/plugin-meeting` exports `ParticipantControl` and `MeetingSession`, which start and stop a meeting's participant process and find its session from outside the plugin, as the product demo's stories in `@dxos/stories-meeting` do.
