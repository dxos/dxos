---
'@dxos/plugin-bitcoin': patch
'@dxos/plugin-ethereum': patch
'@dxos/plugin-finance': patch
---

Crypto wallets sync in the browser, since Bitcoin and Ethereum explorer requests no longer carry trace headers that failed CORS, and checksummed Ethereum addresses now record their history. Chain balances are valued at the cached close instead of zero, and the portfolio dashboard shows its figures only once its queries have loaded.
