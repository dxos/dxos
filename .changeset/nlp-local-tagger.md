---
'@dxos/nlp': minor
'@dxos/plugin-script': patch
'@dxos/edge-compute': patch
---
`@dxos/nlp/local` exports `parseTextLocal` and `localParser`, a part-of-speech tagger that runs on the device (wink-nlp's English model) and returns the same UPOS `Document` as `parseText`, without a model request. Scripts may import `@dxos/nlp/local`, in the app and on EDGE. It is an entry of its own so that consumers of `@dxos/nlp` do not bundle the model.
