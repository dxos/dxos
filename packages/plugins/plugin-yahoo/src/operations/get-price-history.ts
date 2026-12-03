//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import * as CompanyOperation from '@dxos/plugin-finance/CompanyOperation';
import * as Finance from '@dxos/plugin-finance/Finance';

import { InstrumentMissingSymbolError, YahooFetchError } from '../errors.ts';
import { fetchPriceHistory } from '../services/index.ts';

const handler: Operation.WithHandler<typeof CompanyOperation.GetPriceHistory> = CompanyOperation.GetPriceHistory.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ instrument: instrumentRef, range }) {
      const instrument = yield* Database.resolve(instrumentRef, Finance.Instrument);
      const symbol = instrument.symbol?.trim();
      if (!symbol) {
        return yield* Effect.fail(new InstrumentMissingSymbolError());
      }

      return yield* Effect.tryPromise({
        try: () => fetchPriceHistory({ ticker: symbol, ...(range !== undefined ? { range } : {}) }),
        catch: (cause) => (cause instanceof YahooFetchError ? cause : new YahooFetchError(cause)),
      });
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
