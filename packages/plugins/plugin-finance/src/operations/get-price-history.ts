//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import { BaseError } from '@dxos/errors';

import { CompanyOperation, Finance } from '#types';

import * as PriceSources from '../prices/PriceSources.ts';

/** Neither a symbol nor an instrument with one was given. */
export class InstrumentMissingSymbolError extends BaseError.extend(
  'InstrumentMissingSymbolError',
  'Instrument is missing a primary symbol.',
) {}

const handler: Operation.WithHandler<typeof CompanyOperation.GetPriceHistory> = CompanyOperation.GetPriceHistory.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ instrument: instrumentRef, symbol: givenSymbol, range, since }) {
      const instrument = instrumentRef ? yield* Database.resolve(instrumentRef, Finance.Instrument) : undefined;
      const symbol = givenSymbol?.trim() || instrument?.symbol?.trim();
      if (!symbol) {
        return yield* Effect.fail(new InstrumentMissingSymbolError());
      }
      return yield* PriceSources.history({
        symbol,
        ...(instrument?.exchange ? { exchange: instrument.exchange } : {}),
        ...(instrument?.assetClass ? { assetClass: instrument.assetClass } : {}),
        ...(range !== undefined ? { range } : {}),
        ...(since !== undefined ? { since } : {}),
      });
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
