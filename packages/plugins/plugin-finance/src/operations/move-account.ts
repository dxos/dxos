//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Ref } from '@dxos/echo';

import { Finance, FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

const handler: Operation.WithHandler<typeof FinanceOperation.MoveAccount> = FinanceOperation.MoveAccount.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ account: accountRef, portfolio: portfolioRef }) {
      const account = yield* Database.load(accountRef);
      const target = yield* Database.load(portfolioRef);
      const { source, moved } = yield* Ledger.moveAccount(account, target);
      return {
        moved,
        ...(source ? { from: Ref.make(source) } : {}),
        lots: (yield* Ledger.lotsOf(account)).length,
        transactions: (yield* Ledger.items(account, Finance.Transaction)).length,
        valuations: (yield* Ledger.items(account, Finance.Valuation)).length,
      };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
