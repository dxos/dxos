---
'@dxos/nlp': minor
'@dxos/plugin-script': patch
'@dxos/edge-compute': patch
---
`@dxos/nlp/local` exports `parseTextLocal` and `localParser`, a part-of-speech tagger that runs on the device (wink-nlp's English model) and returns the same UPOS `Document` as `parseText`, without a model request. It is an entry of its own, which scripts may import in the app and on EDGE, so that consumers of `@dxos/nlp` do not bundle the model.
