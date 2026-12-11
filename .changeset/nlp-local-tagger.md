---
'@dxos/nlp': minor
'@dxos/plugin-meeting': patch
'@dxos/plugin-script': patch
'@dxos/edge-compute': patch
---
`@dxos/nlp` adds `parseTextLocal` and `localParser`, a part-of-speech tagger that runs on the device (wink-nlp's English model) and returns the same UPOS `Document` as `parseText`, without a model request. Scripts may import `@dxos/nlp`, in the app and on EDGE.

The meeting demo's noun routine takes a capitalized word as a name only when the tagger calls it a proper noun or it is written in capitals, so a greeting such as "Hello" is no longer linked to a person whose name it resembles.
