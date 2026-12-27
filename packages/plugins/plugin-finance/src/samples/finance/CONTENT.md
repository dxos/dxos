# Finance

A household's money in one space: a long-running portfolio with a brokerage account, a EUR retirement account and a
checking account, and a second, newer trading account known only from its broker statement. Everything the finance
plugin shows — the portfolio dashboard, its filters, chart modes and ledger, the instrument pages — has data to show.

- Code: `partial.ts`, applied by `FinanceSpace.ts` (template `org.dxos.plugin.finance.template.finance`).
- Requires: nothing
- Provides: `household`, `statement`, `instruments.<symbol>`, `sample` (the generated household data)
- Clock: `−1065d` to `0d`
- Used by: `FinanceSpace.makeTemplate`, contributed by plugin-finance's `space-templates.ts`

## Contents

- 2 `Finance.Portfolio`, base currency USD.
  - `household` "Household portfolio": the sample from `makeSamplePortfolio`, from `−1065d` to `0d`.
  - `statement` "Trading account": 8 statement rows only — no lots and no valuations.
- 4 `Finance.Account`, each a child of its portfolio (`Obj.Parent`).
  - `household`: `brokerage` (USD), `retirement` (EUR), `checking` (USD).
  - `statement`: `trading` (USD, number ending 4417).
- 8 `Finance.Instrument`, keyed by `ticker/<exchange>` and TradingView symbol: VTI, IWDA, AAPL, NVDA, MSFT, SGOV,
  BND, BTC.
- `Finance.Lot`, children of `household`: one per open or closed lot of the sample, each → `Finance.Instrument`
  (instrument) and → `Finance.Account` (account).
- `Finance.Transaction` in each portfolio's feed:
  - `household`: every transaction of the sample — buys, sells, deposits, transfers, card payments, dividends, tax,
    interest and fees.
  - `statement`: deposit 10,000 (`−30d`); buy 10 MSFT (`−29d`), 15 AAPL (`−28d`), 20 NVDA (`−27d`); sell 5 AAPL
    (`−14d`); MSFT dividend (`−7d`) with its withholding tax (`−7d`); custody fee (`−1d`). Trades → `Finance.Instrument`.
- `Finance.Valuation` in `household`'s feed: one per account per sample day.
- 1 `Collection` "Finance" → both portfolios and the 8 instruments.

## Flows

1. Open "Household portfolio": the dashboard shows value against net deposits, the KPIs, composition, returns, cash &
   P&L, holdings, quarters, fees, activity and the ledger.
2. In "Household portfolio", switch the chart to TWR % and the range to All; toggle the accounts filter to include
   checking; switch the ledger to Spending.
3. Toggle privacy mode (⌘⇧H): every amount blurs.
4. Open "Trading account": holdings and cash come from the 8 rows alone (MSFT 10, AAPL 10, NVDA 20).
5. Open an instrument (AAPL) from the collection: the instrument article opens.

## Checks

- 2 portfolios, 4 accounts, 8 instruments, and the "Finance" collection.
- Lot and valuation counts equal the sample's: `statement` adds none.
- Transactions equal the sample's plus the 8 statement rows.
