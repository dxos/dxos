# @dxos/plugin-yahoo

Answers plugin-finance's price questions from Yahoo Finance's keyless chart endpoint. A headless plugin: it handles
plugin-finance's `CompanyOperation.GetPriceHistory` contract — an instrument's closing prices over a year (daily), five
or ten years (weekly) or its whole history (monthly) — through the EDGE CORS proxy, since Yahoo sends no CORS headers.

## Research pipeline

`moon run plugin-yahoo:ingest` appends daily bars of every listed ticker to the finance research `prices` feed under
`FINANCE_DIR` (default `~/.local/share/dxos/finance`), where `moon run plugin-finance:run` extracts them.

The spec is [`PLUGIN.mdl`](./PLUGIN.mdl).
