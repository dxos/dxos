# @dxos/stories-finance

Cross-cutting finance stories, outside any plugin, that join `plugin-finance` with the plugins that feed it.

- **Bank notifications** (`src/bank-notifications/`, story `BankNotifications`): a pipeline that searches Gmail
  directly — no mailbox sync — classifies each message as a transaction notification or other bank mail
  (statements, security codes, offers), parses card payments, refunds, transfers, deposits and ATM withdrawals from
  fictional banks' wordings and from mail in the style of PKO BP, mBank, Revolut and ING (English and Polish, US and EU
  number formats, HTML and plain text), and records them as
  `Finance.Transaction`s keyed by Gmail message id, so a rerun adds nothing. The story runs it in the browser over a
  mocked Gmail API (`Gmail.Api.mock`) and a fictional mailbox.
- **Broker report assistant** (story `BrokerReportAssistant`): the Composer assistant reads a fictional broker
  statement PDF with the file skill and records its rows in a portfolio with the finance skill. `Live` uses the EDGE
  model; `Scripted` replays the same tool calls offline.

## Importing from a real Gmail account

```bash
moon run stories-finance:bank-import -- --dry-run
```

The script reads Gmail with a refresh token from `.secrets/gmail.env` (or `GOOGLE_ACCESS_TOKEN`) and writes a statement
CSV for the portfolio import; `--echo` records into a local ECHO space instead. Credentials, options and the CSV
columns are in [`src/bank-notifications/README.md`](src/bank-notifications/README.md).
