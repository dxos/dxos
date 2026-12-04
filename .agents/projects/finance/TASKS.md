# Finance — Tasks

_Resume: one PR on `dm/eloquent-darwin-n9x3ud`; phases 1–5 done, Phase 7 (good enough to try) in progress, then polish. Phase 6 is the brief's later items (F-7 in plugin-finance's PLUGIN.mdl). DESIGN.md beside this file maps the packages._

## Phase 1: One finance model

plugin-finance owns the domain model; plugin-ibkr becomes a connector that writes into it.

- [x] **Finance types** — `Instrument`, `Account`, `Portfolio`, `Lot`, `Transaction`, `Valuation`, `AssetClass`,
      `TransactionKind`, in `plugin-finance/src/types/Finance.ts`.
- [x] **Typed observations** — per-kind `values`/`labels` schemas; `makeObservation` validates against them.
- [x] **Migrations** — `Ibkr.Portfolio`, `Ibkr.Instrument`, `Ibkr.Lot` → `Finance.*`, same ids, with a test.
- [x] **Instrument operations move** — `MaterializeInstrument`, `GetInstrumentFundamentals`, the SEC EDGAR client and
      the fundamentals extractor move to plugin-finance (`FinanceOperation`).
- [x] **Fundamentals valuation** — market cap, P/E and P/B from a price and EDGAR shares outstanding.

## Phase 2: IBKR correctness

- [x] **Instrument identity** — the Flex parser reads `conid`, `isin`, `listingExchange`, `assetCategory`,
      `description`; no hard-coded NASDAQ; instruments keyed by conid, ISIN and `ticker/<exchange>`.
- [x] **Accounts** — every row carries `accountId`; one `Finance.Account` per Flex account, child of the portfolio.
- [x] **Stable lot keys** — account-scoped, independent of quantity, so a partial sale updates the lot in place.
- [x] **Per-portfolio feed** — sync and import write to the portfolio's own feed, never a space-wide feed by kind.
- [x] **Transactions** — trades and cash transactions (dividends, interest, fees, deposits) persisted as
      `Finance.Transaction`, keyed by IBKR `transactionID`, deduped across reports.
- [x] **Valuations** — one `Finance.Valuation` per account per report date (equity summary, else positions + cash).
- [x] **Typed side and FX** — `buy`/`sell` kinds; `fxRateToBase` on lots and transactions.
- [x] **Sync runs the whole chain** — report fetch → lots → transactions → valuations in one operation.

## Phase 3: Portfolio surfaces in plugin-finance

- [x] **PortfolioArticle** — holdings grouped by instrument, allocation by asset class and currency, value over time,
      transactions, in base currency.
- [x] **Instrument surfaces move** — `InstrumentArticle`, `InstrumentCard`, `FundamentalsPanel`, `TradingViewChart`.
- [x] **Create objects** — Portfolio and Instrument; IBKR's create entry makes a Portfolio bound to the IBKR connector.
- [x] **IBKR contributes to the portfolio** — import/sync actions, the daily-sync properties panel, a reports companion.
- [x] **Register FinancePlugin in composer-app.**
- [x] **Stories** — portfolio article and instrument surfaces with seeded data.

## Phase 4: stories-finance

- [x] **Package** — `packages/stories/stories-finance`, private, storybook.
- [x] **Bank email pipeline** — a script outside the plugins: plugin-google's `Gmail.Api` service (live Gmail REST, no sync) →
      classify transaction notifications → parse amount, merchant, card, date → `Finance.Transaction` in ECHO.
      Unit tests over sample notifications.
- [x] **Bank email story** — the pipeline over the mocked `Gmail.Api` layer, rendering the parsed transactions.
- [x] **Broker report story** — the assistant reads an attached PDF broker statement and creates transactions through
      a finance skill operation (`FinanceOperation.AddTransactions`).

## Phase 5: Portfolio dashboard (Kura brief)

- [x] **Analytics** — NAV walk, external flows, net deposits, TWR, XIRR, simple return, P&L buckets, composition,
      quarters, cumulative flows (`Analytics`, unit-tested).
- [x] **Dashboard model** — filters, chart modes and ranges, holdings across accounts, ledger tabs; positions and cash
      derived from trades when a portfolio has no lots or valuations.
- [x] **PortfolioDashboard** — hero KPIs, value chart (react-ui-plot `line`), composition, returns, cash & P&L,
      holdings, quarters, fees, ledger; privacy mode and display currency remembered per viewer.
- [x] **Spec** — the brief as F-6 (built) and F-7 (planned), scenarios T-3…T-9, decisions D-9…D-21.
- [x] **Demos** — Playwright recordings of T-3…T-9 on the agent-artifacts bucket.

## Phase 6: Dashboard, later (F-7)

- [ ] **Importers** — Revolut, XTB, Portu, PKO BP, Kraken, BitGo; live ETH/BTC wallets; per-file provenance.
- [ ] **Replay** — FIFO, split-adjusted holdings; position snapshots authoritative; inferred in-kind transfers.
- [ ] **Prices, FX, benchmarks** — daily closes and FX history; SPY and MSCI World with the portfolio's flows.
- [ ] **Country exposure, bank flows, tax views (PIT-38, IKE/IKZE), reconciliation, drag-to-zoom.**

## Phase 7: Good enough to try

- [x] **Tile controls in headers** — chart mode/range, grouping and ledger tabs beside the tile title; content aligned
      with the title; tables on the card surface.
- [x] **Finance space template** — household portfolio, statement-only trading account, instruments (F-8).
- [x] **Single-stock page** — the instrument article shows the viewer's position: KPIs, value vs cost over time, trades.
- [x] **Statement import** — CSV statement → portfolio, from the portfolio toolbar (`ImportStatement`).
- [x] **Email script, live** — Gmail credentials, dry run, CSV export the statement import reads; more bank formats.
- [x] **Company dashboard** — SEC filings (10 fiscal years) and Yahoo prices on the instrument page
      (`CompanyOperation.GetCompanyFinancials`, `GetPriceHistory`).
- [ ] **EDGAR and Yahoo as plugins** — plugin-edgar and plugin-yahoo implement the contracts plugin-finance defines; the
      research pipeline gets its sources injected, so no dependency cycle.
- [ ] **Polish** — split-adjusted EPS; live prices on holdings; per-file import provenance; account picker on import;
      real-mailbox bank wordings.

## Land

- [x] **Specs** — plugin-finance and plugin-ibkr `PLUGIN.mdl` updated, decisions in `## Changelog`.
- [x] **Checks** — typecheck, lint and tests of touched packages; `pnpm format`.
- [x] **Review** — adversarial review of the diff; fixes applied.
- [x] **Changeset, push, draft PR.**
