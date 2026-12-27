//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { FinanceOperation } from '#types';

import * as Ledger from '../ledger/Ledger.ts';
import * as PriceCache from '../prices/PriceCache.ts';

const handler: Operation.WithHandler<typeof FinanceOperation.RefreshPriceHistory> =
  FinanceOperation.RefreshPriceHistory.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ since }) {
        // The first dashboard opened in a session runs this, which makes it where stored portfolios are migrated.
        yield* Ledger.migrateAll();
        yield* PriceCache.migrateLegacy();
        const day = yield* PriceCache.today;
        const fallback = since ?? PriceCache.addDays(day, -365);
        const instruments = yield* PriceCache.refresh(yield* PriceCache.heldListings(fallback));
        // After the instruments, since the currency each one is quoted in is known only once its closes are cached.
        const fx = yield* PriceCache.refresh(yield* PriceCache.heldFxListings(fallback));
        return {
          listings: instruments.listings + fx.listings,
          added: instruments.added + fx.added,
          failed: [...instruments.failed, ...fx.failed],
        };
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
