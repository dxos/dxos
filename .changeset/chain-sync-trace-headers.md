---
'@dxos/plugin-bitcoin': patch
'@dxos/plugin-ethereum': patch
'@dxos/plugin-finance': patch
---

Crypto accounts sync and are valued in the browser. Bitcoin and Ethereum explorer requests no longer carry the `b3` and `traceparent` trace headers, which made every request fail its CORS preflight with `Failed to fetch`. An Ethereum account whose addresses were stored checksummed (mixed case) now records its history and token balances. A stored lot with no value of its own, such as a chain balance, is valued at the cached close in the portfolio summary and dashboard instead of showing as zero. The portfolio dashboard waits for its queries to load before it shows its figures, so it no longer passes through partial totals.
