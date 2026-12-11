//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

const handler: Operation.WithHandler<typeof FinanceOperation.MergeInstruments> = FinanceOperation.MergeInstruments.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ keep, duplicate }) {
      return yield* Ledger.mergeInstruments(yield* Database.load(keep), yield* Database.load(duplicate));
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
