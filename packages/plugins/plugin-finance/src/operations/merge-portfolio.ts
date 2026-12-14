//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

const handler: Operation.WithHandler<typeof FinanceOperation.MergePortfolio> = FinanceOperation.MergePortfolio.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ source, target }) {
      return yield* Ledger.mergePortfolio(yield* Database.load(source), yield* Database.load(target));
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
