---
'@dxos/compute-runtime': patch
'@dxos/edge-compute': patch
'@dxos/edge-client': patch
---

Resetting a remote feed trigger writes `Feed.START` to its cursor in ECHO, as for a local one: EDGE keeps the same cursor and sees the change. The EDGE reset endpoint and its client calls are removed.
