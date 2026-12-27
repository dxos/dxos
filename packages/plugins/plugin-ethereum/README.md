# @dxos/plugin-ethereum

Watch-only Ethereum accounts in a finance portfolio (plugin-finance). Add one or more public `0x` addresses and the
plugin reads their ether and ERC-20 balances and history from an Etherscan-compatible block explorer — no keys, no
signing.

## How it works

- **Add an account** from a portfolio's toolbar: **Add Ethereum account** asks for a name and the addresses, creates a
  `Finance.Account` (`kind: crypto`, `chain: ethereum`) under the portfolio, and syncs it at once. The portfolio gets a
  daily background sync (06:45 UTC, while the app is open); **Sync Ethereum** in the toolbar runs it on demand.
- **Sync** reads each address's ether balance, transactions, internal ether transfers and ERC-20 transfers from
  `https://eth.blockscout.com/api` (sequential, a second apart, retried with backoff), starting at the newest block
  already stored. New rows are stored raw on the account, keyed by kind, hash and position.
- **Materialize**: per transaction and asset, what the account received and sent nets to a deposit or a withdrawal,
  plus a fee in ETH when one of its addresses sent the transaction, with the signed amount in `quantity` and no cash
  amount. Ether is the `ETH` instrument (`crypto/ETH`); a token is keyed by its contract and carries its own symbol;
  both are asset class crypto, priced as `<SYMBOL>-USD`. A transfer between the account's own addresses records only
  its fee. Each holding is an open lot: ether at the explorer's balance, tokens at what their transfers add up to.

## Etherscan or another explorer

Keyless Blockscout allows 10 requests an hour, and a sync makes four per address. To use Etherscan, or Blockscout
with a key, add an **Ethereum block explorer** connection: set the API URL (e.g. `https://api.etherscan.io/v2/api?chainid=1`) and the key.

Pending transactions are recorded once a block includes them. ENS names are not resolved: enter the `0x` address.

## Fixtures

The tests replay explorer responses recorded from public addresses. To re-record them:

```bash
node scripts/record-fixtures.ts
```

`ETHEREUM_LIVE=1 moon run plugin-ethereum:test` also runs a test against the live API.

See [`PLUGIN.mdl`](./PLUGIN.mdl) for the full specification.
