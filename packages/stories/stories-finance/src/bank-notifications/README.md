# Bank notifications from Gmail

`cli.ts` searches your Gmail for bank transaction notifications, parses the amount, counterparty, card or account
digits and date of each, and writes a statement CSV that the finance plugin imports. Nothing is synced: the script
reads the matching messages in memory and writes only the CSV. It keeps bank transfers in and out by default; `--all`
also keeps retail (card payments, refunds, cash withdrawals).

This is the offline path, for use without Composer. It converts mail to ECHO `Message`s and runs the
[`@dxos/pipeline`](../../../../core/compute/pipeline) stages in `BankStage.ts` (classify, parse) over them. In Composer a
Script over a synced Mailbox records the transfers with its own, smaller set of stages written in the script (see the
package README).

## 1. Get Gmail credentials

The script needs read access to Gmail (`https://www.googleapis.com/auth/gmail.readonly`). Use one of these:

- **A refresh token (recommended).** It does not expire after an hour. You need an OAuth client (Google Cloud
  Console → APIs & Services → Credentials → OAuth client ID, type "Desktop app", with the Gmail API enabled and your
  account added as a test user). Then get a refresh token for it, for example in the
  [OAuth Playground](https://developers.google.com/oauthplayground/) with "Use your own OAuth credentials" set, or with
  `node packages/stories/stories-brain/scripts/google-auth.mjs`.
- **An access token.** Get one in the OAuth Playground with the `gmail.readonly` scope. It is valid for one hour.

## 2. Put the credentials in `.secrets/gmail.env`

Create the file at the repository root. Only you can read it, and git ignores it:

```bash
umask 077 && mkdir -p .secrets && touch .secrets/gmail.env && chmod 600 .secrets/gmail.env
```

Open `.secrets/gmail.env` in an editor and add the three values. Do not paste them into a shell command or a chat:

```bash
client_id=
client_secret=
refresh_token=
```

The script also reads `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` or `GOOGLE_ACCESS_TOKEN` from
the environment, and plugin-google's live-test files (`.secrets/client_secret_*.json` and `.secrets/gmail.json`). An
exported `GOOGLE_ACCESS_TOKEN` wins over a refresh token. The first line of the output names the sources it used.

## 3. Look at what it finds

Run from `packages/stories/stories-finance`. First check what is parsed, without writing anything:

```bash
moon run stories-finance:bank-import -- --dry-run --verbose
```

The default search is mail from PKO BP, mBank, Revolut and ING in the last 30 days. For other banks, or to narrow it
to the exact sender addresses your banks use, give a Gmail search:

```bash
moon run stories-finance:bank-import -- --dry-run --query 'from:(alerts@yourbank.example)' --since 2026-10-01
```

`--verbose` lists each message with its class (`parsed`, `transaction`, `statement`, `security`, `marketing`,
`other`). Mail listed under "Looked like transactions but no wording matched" needs a new pattern in `parse.ts`.

## 4. Write the CSV

```bash
moon run stories-finance:bank-import -- --out ~/bank-transactions.csv
```

The file has one row per transaction, with these columns:

| Column                       | Value                                                                 |
| ---------------------------- | --------------------------------------------------------------------- |
| `date`                       | ISO date, with the time when the mail gives one (`2026-11-28T08:03`)  |
| `type`                       | `payment`, `refund`, `deposit`, `transfer` or `withdrawal`            |
| `symbol`, `quantity`, `price` | empty                                                                 |
| `amount`                     | signed: negative for money that leaves the account                    |
| `currency`                   | ISO 4217 code                                                         |
| `description`                | the merchant, payer or payee, else the mail's subject                 |
| `account`                    | bank, account kind and last four digits, e.g. `mBank Checking 5521`   |

The default output is `~/bank-transactions.csv`, outside the repository, because the file holds your financial data.

## 5. Import the CSV

In Composer, open the portfolio and import the file with the finance plugin's CSV statement import, which reads the
columns above by name. The CSV carries no Gmail message id, so unless the import dedupes rows itself, export each period
once with `--since` rather than re-importing overlapping files.

To skip the CSV, `--echo` records the transactions in a local ECHO space instead (in `~/.local/share/dxos/bank-import`,
or `--dir`). That space is not your Composer space and does not replicate.

## Formats it reads

| Bank style   | Language       | Layout                         | Example                                                   |
| ------------ | -------------- | ------------------------------ | --------------------------------------------------------- |
| PKO BP       | Polish         | labelled lines                 | `Kwota: 1 234,56 PLN` / `Miejsce: …`                      |
| mBank        | Polish (ASCII) | one SMS-like line              | `Autoryzacja karty *5521 na kwote 89,99 PLN w …`          |
| Revolut      | English        | prose                          | `You spent €12.50 at … on 27 Nov 2026 at 13:05`           |
| ING          | Polish         | HTML table or prose            | `Kwota: -45,90 zł`, `wpłynął przelew 1.250,00 PLN od …`   |
| Any sender   | English/Polish | card payment, ATM, transfers, refund | `Purchase at … for EUR 23.40`, `Wypłata z bankomatu` |

The fixtures in `inbox.ts` are invented emails written in each bank's style, not copies of real ones, so expect to
adjust a pattern when a real notification is worded differently.
