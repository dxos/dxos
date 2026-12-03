//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Ref } from '@dxos/echo';

import { FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';
import { recordTransactions } from './record-transactions.ts';

/** Foreign-key source of transactions recorded from a document, scoped by the document's own row ids. */
export const IMPORT_SOURCE = 'org.dxos.plugin.finance.import';

const handler: Operation.WithHandler<typeof FinanceOperation.AddTransactions> = FinanceOperation.AddTransactions.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, account: accountInput, transactions }) {
      const portfolio = portfolioRef ? yield* Database.load(portfolioRef) : undefined;
      const feed = portfolio ? yield* Database.load(portfolio.feed) : undefined;
      const account = accountInput ? yield* Ledger.findOrCreateAccount(accountInput, portfolio) : undefined;
      const added = yield* recordTransactions({ feed, account, transactions, source: IMPORT_SOURCE });
      return {
        added,
        skipped: transactions.length - added,
        ...(account ? { account: Ref.make(account) } : {}),
      };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
