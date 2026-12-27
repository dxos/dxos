//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';

import { EdgarFetchError, EdgarTickerNotFoundError, InstrumentMissingSymbolError } from '../errors.ts';
import { fetchEdgarFundamentals } from '../services/index.ts';

const handler: Operation.WithHandler<typeof FinanceOperation.GetInstrumentFundamentals> =
  FinanceOperation.GetInstrumentFundamentals.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ instrument: instrumentRef, price }) {
        const instrument = yield* Database.resolve(instrumentRef, Finance.Instrument);
        const symbol = instrument.symbol?.trim();
        if (!symbol) {
          return yield* Effect.fail(new InstrumentMissingSymbolError());
        }

        return yield* Effect.tryPromise({
          try: () => fetchEdgarFundamentals({ ticker: symbol, price }),
          catch: (cause) =>
            cause instanceof EdgarFetchError || cause instanceof EdgarTickerNotFoundError
              ? cause
              : new EdgarFetchError(cause),
        });
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
