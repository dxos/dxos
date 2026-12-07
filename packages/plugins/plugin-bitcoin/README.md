# @dxos/plugin-bitcoin

Watch-only Bitcoin accounts in a finance portfolio (plugin-finance). Add one or more public addresses and the plugin
reads their balance and transaction history from a public [Esplora](https://github.com/Blockstream/esplora) API — no
keys, no signing, no account to connect.

## How it works

- **Add an account** from a portfolio's toolbar: **Add Bitcoin account** asks for a name and the addresses (`1…`,
  `3…`, `bc1q…`, `bc1p…`), creates a `Finance.Account` (`kind: crypto`, `chain: bitcoin`) under the portfolio, and
  syncs it at once. The portfolio gets a daily background sync (06:30 UTC, while the app is open); **Sync Bitcoin** in
  the toolbar runs it on demand.
- **Sync** reads each address's confirmed history page by page from `https://blockstream.info/api` (sequential,
  retried with backoff) and stops at the newest transaction already stored, so a rerun reads one page per address. New
  transactions are appended raw to the account's own feed, keyed by txid.
- **Materialize**: every stored transaction the account takes part in becomes ledger rows from the account's point of
  view — a deposit, a withdrawal, and a fee when the account paid it — on the `BTC` instrument (asset class crypto, priced as `BTC-USD`), with the signed BTC
  in `quantity` and no cash amount. A transfer between the account's own addresses records only its fee. The confirmed
  balance is one open lot that plugin-finance's price cache values.

Unconfirmed transactions are recorded once they confirm. Extended public keys (xpub/zpub) are not supported yet: add
the addresses themselves.

## Fixtures

The tests replay Esplora responses recorded from public addresses. To re-record them:

```bash
node scripts/record-fixtures.ts
```

`BITCOIN_LIVE=1 moon run plugin-bitcoin:test` also runs a test against the live API.

See [`PLUGIN.mdl`](./PLUGIN.mdl) for the full specification.
