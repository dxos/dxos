# @dxos/plugin-edgar

Answers plugin-finance's company questions from SEC EDGAR, with no API key. A headless plugin: it handles two
plugin-finance operation contracts, which plugin-finance's instrument surfaces and finance skill invoke.

- `FinanceOperation.GetInstrumentFundamentals` — the latest filed figures as a `FundamentalsSnapshot`; with a price,
  also market cap, P/E and P/B.
- `CompanyOperation.GetCompanyFinancials` — ten fiscal years of income, cash-flow and balance-sheet figures in USD, with
  the filer's name and shares outstanding.

Both resolve the instrument's symbol to a CIK and read the SEC's company facts (XBRL) through the EDGE CORS proxy.

## Research pipeline

`moon run plugin-edgar:ingest` appends company filings, Form 4 insider trades and 13F holdings to the finance research
feeds under `FINANCE_DIR` (default `~/.local/share/dxos/finance`), where `moon run plugin-finance:run` extracts them.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
