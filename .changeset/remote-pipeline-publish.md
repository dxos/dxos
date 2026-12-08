---
'@dxos/plugin-routine': patch
'@dxos/plugin-script': patch
'@dxos/edge-compute': patch
---

A pipeline with a remote trigger runs on EDGE: enabling it publishes its script as a function and points the remote trigger at it, and EDGE's script runtime now serves `@dxos/pipeline`.
