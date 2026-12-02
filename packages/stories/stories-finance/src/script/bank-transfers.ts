//
// Copyright 2026 DXOS.org
//

import * as Script from '@dxos/compute/Script';
import { type Database } from '@dxos/echo';

/** Name of the portfolio the script records into. */
export const BANK_PORTFOLIO = 'Bank';

/**
 * Records the bank transfers reported by the mail in the space's mailboxes into the Bank portfolio. It reads every
 * message on each run rather than only the new one: each transaction is keyed by its message's id, so AddTransactions
 * skips what an earlier run recorded and a run is correct however much mail arrived since the last.
 *
 * AddTransactions is plugin-finance's operation, which a script cannot import; it is declared here by its key, since
 * the invoker finds a handler by key. The portfolio is declared a Ref so the input the process records encodes it as a
 * URI; the rest is plain data.
 */
export const BANK_TRANSFERS_SCRIPT = `import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import * as Operation from '@dxos/compute/Operation';
import { DXN, Database, Filter, Obj, Query, Ref } from '@dxos/echo';
import { Pipeline } from '@dxos/pipeline';
import { BankStage } from '@dxos/pipeline-bank';

const AddTransactions = Operation.make({
  meta: { key: DXN.make('org.dxos.operation.finance.addTransactions'), name: 'Add transactions' },
  input: Schema.Struct({
    portfolio: Schema.optional(Ref.Ref(Obj.Unknown)),
    account: Schema.Any,
    transactions: Schema.Array(Schema.Any),
  }),
  output: Schema.Struct({ added: Schema.Number, skipped: Schema.Number }),
});

const ImportBankTransfers = Operation.make({
  meta: { key: DXN.make('com.example.operation.importBankTransfers'), name: 'Import bank transfers' },
  input: Schema.Any,
  output: Schema.Struct({ messages: Schema.Number, transfers: Schema.Number, added: Schema.Number }),
  services: [Database.Service],
});

export default ImportBankTransfers.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const portfolios = yield* Database.query(Filter.type(DXN.make('org.dxos.type.finance.portfolio'))).run;
      const portfolio = portfolios.find((portfolio) => portfolio.name === '${BANK_PORTFOLIO}');
      const spaceId = yield* Database.spaceId;

      const messages = [];
      const mailboxes = yield* Database.query(Filter.type(DXN.make('org.dxos.type.mailbox'))).run;
      for (const mailbox of mailboxes) {
        const feed = yield* Database.load(mailbox.feed);
        messages.push(
          ...(yield* Database.query(Query.select(Filter.type(DXN.make('org.dxos.type.message'))).from(feed)).run),
        );
      }

      let transfers = 0;
      let added = 0;
      yield* Stream.fromIterable(messages).pipe(
        BankStage.classify,
        BankStage.parse,
        BankStage.transfersOnly,
        BankStage.toTransactionInput,
        BankStage.byAccount(),
        Pipeline.run({
          sink: ({ account, transactions }) =>
            Operation.invoke(
              AddTransactions,
              { ...(portfolio ? { portfolio: Ref.make(portfolio) } : {}), account, transactions },
              { spaceId },
            ).pipe(
              Effect.map((result) => {
                transfers += transactions.length;
                added += result.added;
                console.log(account.name + ': ' + transactions.length + ' transfers, ' + result.added + ' new');
              }),
            ),
        }),
      );

      console.log('read', messages.length, 'messages; recorded', added, 'of', transfers, 'transfers');
      return { messages: messages.length, transfers, added };
    }),
  ),
);
`;

/** Adds the script; the viewer, or the assistant, automates it with `ScriptSkill.AutomateScript`. */
export const seedBankTransfers = async (db: Database.Database): Promise<Script.Script> => {
  const script = db.add(Script.make({ name: 'Import bank transfers', source: BANK_TRANSFERS_SCRIPT }));
  await db.flush({ indexes: true });
  return script;
};
