---
'@dxos/nlp': minor
'@dxos/plugin-script': patch
'@dxos/edge-compute': patch
---
`@dxos/nlp` adds `parseTextLocal` and `localParser`, a part-of-speech tagger that runs on the device (wink-nlp's English model) and returns the same UPOS `Document` as `parseText`, without a model request. Scripts may import `@dxos/nlp`, in the app and on EDGE.
