//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { FinanceOperation } from '#types';

import * as PriceCache from '../prices/PriceCache.ts';

const handler: Operation.WithHandler<typeof FinanceOperation.RefreshPriceHistory> =
  FinanceOperation.RefreshPriceHistory.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ since }) {
        const day = yield* PriceCache.today;
        const listings = yield* PriceCache.heldListings(since ?? PriceCache.addDays(day, -365));
        return yield* PriceCache.refresh(listings);
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
