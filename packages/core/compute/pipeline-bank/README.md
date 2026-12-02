# @dxos/pipeline-bank

[`@dxos/pipeline`](../pipeline) stages that read bank notification mail into transactions. The input is an ECHO
`Message` (`@dxos/types`) as mail sync stores it, so the same stages run in a Composer script over a synced Mailbox and
in a CLI over messages fetched from Gmail.

```ts
import * as Stream from 'effect/Stream';

import { Pipeline } from '@dxos/pipeline';
import { BankStage } from '@dxos/pipeline-bank';

Stream.fromIterable(messages).pipe(
  BankStage.classify, // Message → { message, mail, category }
  BankStage.parse, // → + notification (the transaction it reports), when a template reads it
  BankStage.transfersOnly, // bank transfers in and out; card payments, refunds and cash withdrawals are dropped
  BankStage.toTransactionInput, // → { account, transaction }, shaped as FinanceOperation.AddTransactions input
  BankStage.byAccount(), // → { account, transactions[] }, one AddTransactions call per account
  Pipeline.run({ sink }),
);
```

- `classify` sorts mail into `transaction`, `security`, `statement`, `marketing` and `other`, so codes, statements and
  offers are never read as transactions.
- `parse` reads amounts, dates, counterparties and card or account digits from three fictional banks' wordings and from
  mail in the style of PKO BP, mBank, Revolut and ING (English and Polish, US and EU number formats, HTML and plain
  text).
- A transaction's `id` is the message's provider id (its Gmail id), which makes a re-import add nothing.

The package depends on core packages only. Its transaction and account records match plugin-finance's
`FinanceOperation.TransactionInput` and `AccountInput` by shape, without importing them.

`@dxos/pipeline-bank/testing` exports a fictional mailbox of bank mail (`BANK_MAILS`, `bankMessages()`).
