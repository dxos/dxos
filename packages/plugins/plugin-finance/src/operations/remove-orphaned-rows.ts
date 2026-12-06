//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Feed } from '@dxos/echo';

import { FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

const handler: Operation.WithHandler<typeof FinanceOperation.RemoveOrphanedRows> =
  FinanceOperation.RemoveOrphanedRows.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ portfolio: portfolioRef }) {
        const portfolio = yield* Database.load(portfolioRef);
        const { feed, orphaned } = yield* Ledger.historyOf(portfolio);
        const rows = [...orphaned.transactions, ...orphaned.valuations];
        if (rows.length > 0) {
          yield* Feed.remove(feed, rows);
          yield* Database.flush();
        }
        return { transactions: orphaned.transactions.length, valuations: orphaned.valuations.length };
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
