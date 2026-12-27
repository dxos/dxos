# Finance — Design

The spec is `packages/plugins/plugin-finance/PLUGIN.mdl` (model, operations, dashboard features F-6, the planned F-7,
scenarios T-3…T-9, decisions D-9…D-20); IBKR's side is `packages/plugins/plugin-ibkr/PLUGIN.mdl`. This file records
only what the specs do not: how the pieces are split across packages.

## Packages

| Package                        | Owns                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `plugin-finance`               | `Finance.*` types, `FinanceOperation`, `Ledger` (dedupe, accounts, holdings), `Analytics` (NAV, TWR, XIRR, P&L), the dashboard, instrument research, the finance skill, the research pipeline |
| `plugin-ibkr`                  | Flex Web Service client and parser, raw `Ibkr.Report`s, the sync chain into `Finance.*`, migrations from the old `Ibkr.*` types, the daily-sync trigger |
| `react-ui-plot`                | the `line` chart type (time axis, dashed series, masked values) the dashboard reuses     |
| `stories-finance`              | the bank-notification pipeline script and its story; the broker-statement assistant story |

## Data flow

```
IBKR Flex ──► Ibkr.Report (portfolio feed) ──► SyncPortfolio ──► Finance.Account / Lot / Transaction / Valuation
PDF statement ──► assistant (finance skill) ──► AddTransactions ──► Finance.Transaction
Gmail (GoogleMailApi, no sync) ──► classify ──► parse ──► Finance.Transaction (bank account)
Finance.* ──► dashboard model (Analytics) ──► PortfolioDashboard (react-ui-plot, react-ui-table)
```
