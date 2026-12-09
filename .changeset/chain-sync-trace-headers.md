---
'@dxos/plugin-bitcoin': patch
'@dxos/plugin-ethereum': patch
---

The Bitcoin and Ethereum account syncs work in the browser again: their explorer requests no longer carry the `b3` and `traceparent` trace headers, which made every request fail its CORS preflight with `Failed to fetch`.
