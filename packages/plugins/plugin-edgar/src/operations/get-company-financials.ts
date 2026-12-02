//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import * as CompanyOperation from '@dxos/plugin-finance/CompanyOperation';
import * as Finance from '@dxos/plugin-finance/Finance';

import { EdgarFetchError, EdgarTickerNotFoundError, InstrumentMissingSymbolError } from '../errors.ts';
import { fetchEdgarFinancials } from '../services/index.ts';

const handler: Operation.WithHandler<typeof CompanyOperation.GetCompanyFinancials> =
  CompanyOperation.GetCompanyFinancials.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ instrument: instrumentRef, years }) {
        const instrument = yield* Database.resolve(instrumentRef, Finance.Instrument);
        const symbol = instrument.symbol?.trim();
        if (!symbol) {
          return yield* Effect.fail(new InstrumentMissingSymbolError());
        }

        return yield* Effect.tryPromise({
          try: () => fetchEdgarFinancials({ ticker: symbol, ...(years !== undefined ? { years } : {}) }),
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
