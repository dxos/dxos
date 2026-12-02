# @dxos/stories-finance

Cross-cutting finance stories, outside any plugin, that join `plugin-finance` with the plugins that feed it.

- **Bank notifications** (`src/bank-notifications/`, story `BankNotifications`): a pipeline that searches Gmail
  directly — no mailbox sync — classifies each message as a transaction notification or other bank mail
  (statements, security codes, offers), parses card payments, refunds, transfers, deposits and ATM withdrawals from
  three fictional banks' wordings (US and EU number formats, HTML and plain text), and records them as
  `Finance.Transaction`s keyed by Gmail message id, so a rerun adds nothing. The story runs it in the browser over a
  mocked Gmail API (`Gmail.Api.mock`) and a fictional mailbox.
- **Broker report assistant** (story `BrokerReportAssistant`): the Composer assistant reads a fictional broker
  statement PDF with the file skill and records its rows in a portfolio with the finance skill. `Live` uses the EDGE
  model; `Scripted` replays the same tool calls offline.

## Importing from a real Gmail account

```bash
GOOGLE_ACCESS_TOKEN=<OAuth access token with gmail.readonly> moon run stories-finance:bank-import
```

The script writes only the parsed transactions, under a portfolio named "Bank", to a local persistent client
(`BANK_IMPORT_DIR`, default `~/.local/share/dxos/bank-import`); nothing replicates to EDGE. `BANK_IMPORT_QUERY`
overrides the Gmail search. The parsers read the fictional banks' templates in `src/bank-notifications/parse.ts`;
add a template there for a real bank's wording.
