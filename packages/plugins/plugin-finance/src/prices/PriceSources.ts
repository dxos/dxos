//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Filter } from '@dxos/echo';
import { BaseError } from '@dxos/errors';

import { type CompanyOperation, PriceSource } from '#types';

/** No price source quotes the listing, or every one that does failed; `context.reasons` says which. */
export class PriceSourceError extends BaseError.extend('PriceSourceError', 'No price source answered.') {}

/**
 * The sources that quote a listing, the most specialised first: a source of one asset class knows its market
 * better than one that quotes every class. A listing of unknown class (a bare symbol) is asked of them all.
 */
export const forListing = ({ assetClass }: Pick<PriceSource.Listing, 'assetClass'>) =>
  ServiceBroker.query(
    PriceSource.Contract,
    assetClass === undefined ? undefined : Filter.props({ assetClasses: Filter.contains(assetClass) }),
  ).pipe(
    Effect.map((sources) =>
      [...sources].sort((left, right) => left.metadata.assetClasses.length - right.metadata.assetClasses.length),
    ),
  );

/** A listing's closes from the first source that answers; a source that fails hands the listing to the next. */
export const history = Effect.fn('PriceSources.history')(function* (listing: PriceSource.Listing) {
  const sources = yield* forListing(listing);
  const reasons: string[] = [];
  for (const source of sources) {
    const answer = yield* source.pipe(
      Effect.flatMap((client) => client.history(listing)),
      Effect.scoped,
      Effect.result,
    );
    if (answer._tag === 'Success') {
      const closes: CompanyOperation.PriceHistory = answer.success;
      return closes;
    }
    reasons.push(`${source.metadata.name}: ${answer.failure.message}`);
  }
  return yield* Effect.fail(
    new PriceSourceError({
      message:
        sources.length === 0
          ? `No price source quotes ${listing.assetClass ?? 'this'} listings; enable a market-data plugin.`
          : `No price source answered for ${listing.symbol} (${reasons.join('; ')}).`,
      context: { symbol: listing.symbol, reasons },
    }),
  );
});
