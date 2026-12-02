# @dxos/stories-finance

Cross-cutting finance stories, outside any plugin, that join `plugin-finance` with the plugins that feed it.

- **Bank transfers script** (`src/script/`, story `BankTransfersScript`): the Composer way to import bank mail. Gmail
  sync stores mail as `Message`s in a Mailbox feed; a Script (plugin-script) runs a
  [`@dxos/pipeline`](../../core/compute/pipeline) over them with stages written in the script itself —
  `mail → transfers → parse → byAccount`, with a regex per bank wording in English and Polish — and records each
  account's transfers with plugin-finance's `AddTransactions`, which it resolves by key with `Database.resolve`, keyed
  by Gmail id so a rerun adds nothing. Only bank transfers in and out are
  kept; card payments, refunds and cash withdrawals are retail and dropped. "Run once" runs it; `AutomateScript` adds a
  routine that runs it on each new message. The story seeds a Mailbox with the fictional bank mail in `src/bank-notifications/inbox.ts`, a Bank
  portfolio and the Script; `autocue/bank-transfers-script.mjs` records the demo.
- **Bank notifications** (`src/bank-notifications/`, story `BankNotifications`): a fuller classifier and parser
  (`classify.ts`, `parse.ts`, every transaction kind) as `@dxos/pipeline` stages in a CLI that reads Gmail directly — no Composer, no mailbox sync — converting each message to a `Message` first. It records the
  transactions as `Finance.Transaction`s keyed by Gmail message id or writes a statement CSV; it keeps transfers by
  default and retail too with `--all`. The story runs it in the browser over a mocked Gmail API (`Gmail.Api.mock`).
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
