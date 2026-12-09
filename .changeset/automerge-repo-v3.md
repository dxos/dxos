---
'@dxos/echo': minor
---

ECHO now runs on automerge-repo 3 and always syncs through Subduction 0.29, over the mesh as well as with EDGE; classical Automerge sync and the `useSubduction` option of `EchoHost` are removed. Local data migrates in place on first open, so a client cannot go back to an earlier version afterwards.
