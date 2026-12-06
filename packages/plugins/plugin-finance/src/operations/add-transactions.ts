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
      if (portfolio) {
        yield* Ledger.migratePortfolio(portfolio);
      }
      const resolved = accountInput ? yield* Ledger.resolveAccount(accountInput, portfolio) : undefined;
      // Every row lives in an account's feed, so rows that name no account go to the unassigned one.
      const account = resolved?.account ?? (yield* Ledger.unassignedAccount(portfolio));
      const added = yield* recordTransactions({ account, transactions, source: IMPORT_SOURCE });
      return {
        added,
        skipped: transactions.length - added,
        account: Ref.make(account),
        ...(resolved
          ? {
              accountCreated: resolved.created,
              ...(resolved.enriched.length > 0 ? { accountEnriched: [...resolved.enriched] } : {}),
              ...(resolved.warnings.length > 0 ? { warnings: [...resolved.warnings] } : {}),
            }
          : {}),
      };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
