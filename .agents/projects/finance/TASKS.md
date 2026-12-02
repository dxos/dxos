# Finance — Tasks

_Resume: one PR on `dm/eloquent-darwin-n9x3ud`. Work the open items top to bottom; the DESIGN.md beside this file
holds the model and the decisions._

## Phase 1: One finance model

plugin-finance owns the domain model; plugin-ibkr becomes a connector that writes into it.

- [ ] **Finance types** — `Instrument`, `Account`, `Portfolio`, `Lot`, `Transaction`, `Valuation`, `AssetClass`,
      `TransactionKind`, in `plugin-finance/src/types/Finance.ts`.
- [ ] **Typed observations** — per-kind `values`/`labels` schemas; `makeObservation` validates against them.
- [ ] **Migrations** — `Ibkr.Portfolio`, `Ibkr.Instrument`, `Ibkr.Lot` → `Finance.*`, same ids, with a test.
- [ ] **Instrument operations move** — `MaterializeInstrument`, `GetInstrumentFundamentals`, the SEC EDGAR client and
      the fundamentals extractor move to plugin-finance (`FinanceOperation`).
- [ ] **Fundamentals valuation** — market cap, P/E and P/B from a price and EDGAR shares outstanding.

## Phase 2: IBKR correctness

- [ ] **Instrument identity** — the Flex parser reads `conid`, `isin`, `listingExchange`, `assetCategory`,
      `description`; no hard-coded NASDAQ; instruments keyed by conid, ISIN and `ticker/<exchange>`.
- [ ] **Accounts** — every row carries `accountId`; one `Finance.Account` per Flex account, child of the portfolio.
- [ ] **Stable lot keys** — account-scoped, independent of quantity, so a partial sale updates the lot in place.
- [ ] **Per-portfolio feed** — sync and import write to the portfolio's own feed, never a space-wide feed by kind.
- [ ] **Transactions** — trades and cash transactions (dividends, interest, fees, deposits) persisted as
      `Finance.Transaction`, keyed by IBKR `transactionID`, deduped across reports.
- [ ] **Valuations** — one `Finance.Valuation` per account per report date (equity summary, else positions + cash).
- [ ] **Typed side and FX** — `buy`/`sell` kinds; `fxRateToBase` on lots and transactions.
- [ ] **Sync runs the whole chain** — report fetch → lots → transactions → valuations in one operation.

## Phase 3: Portfolio surfaces in plugin-finance

- [ ] **PortfolioArticle** — holdings grouped by instrument, allocation by asset class and currency, value over time,
      transactions, in base currency.
- [ ] **Instrument surfaces move** — `InstrumentArticle`, `InstrumentCard`, `FundamentalsPanel`, `TradingViewChart`.
- [ ] **Create objects** — Portfolio and Instrument; IBKR's create entry makes a Portfolio bound to the IBKR connector.
- [ ] **IBKR contributes to the portfolio** — import/sync actions, the daily-sync properties panel, a reports companion.
- [ ] **Register FinancePlugin in composer-app.**
- [ ] **Stories** — portfolio article and instrument surfaces with seeded data.

## Phase 4: stories-finance

- [ ] **Package** — `packages/stories/stories-finance`, private, storybook.
- [ ] **Bank email pipeline** — a script outside the plugin: `GmailReader` service (live Gmail REST, no sync) →
      classify transaction notifications → parse amount, merchant, card, date → `Finance.Transaction` in ECHO.
      Unit tests over sample notifications.
- [ ] **Bank email story** — the pipeline over a mocked `GmailReader` layer, rendering the parsed transactions.
- [ ] **Broker report story** — the assistant reads an attached PDF broker statement and creates transactions through
      a finance skill operation (`FinanceOperation.AddTransactions`).

## Phase 5: Land

- [ ] **Specs** — plugin-finance and plugin-ibkr `PLUGIN.mdl` updated, decisions in `## Changelog`.
- [ ] **Checks** — typecheck, lint and tests of touched packages; `pnpm format`.
- [ ] **Review** — adversarial review of the diff; fixes applied.
- [ ] **Changeset, push, draft PR.**
