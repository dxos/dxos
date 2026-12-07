//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as Service from '@dxos/compute/Service';

import * as CompanyOperation from './CompanyOperation.ts';
import * as Finance from './Finance.ts';

/** What a price source states about itself, for a consumer to choose one by. */
export const Metadata = Schema.Struct({
  /** Names the source in the closes it returns and in a failure. */
  name: Schema.String,
  /** The asset classes it quotes; a listing of another class is not asked of it. */
  assetClasses: Schema.Array(Finance.AssetClass),
});
export type Metadata = Schema.Schema.Type<typeof Metadata>;

/** A listing as a source is asked for it: the symbol, and what tells the source which market it trades on. */
export const Listing = Schema.Struct({
  symbol: Schema.String,
  exchange: Schema.optional(Schema.String),
  assetClass: Schema.optional(Finance.AssetClass),
  range: Schema.optional(CompanyOperation.PriceRange),
  /** ISO day: daily closes from this day to today, instead of a range. */
  since: Schema.optional(Schema.String),
});
export type Listing = Schema.Schema.Type<typeof Listing>;

/**
 * A market-data source of closing prices. Several plugins provide it at once (`Service.provideInstance`), each for
 * the asset classes its metadata names; `PriceSources.history` finds the ones that quote a listing.
 */
export const Contract = Service.make('org.dxos.service.finance.priceSource', {
  version: '0.1.0',
  metadata: Metadata,
  methods: {
    history: { payload: Listing, success: CompanyOperation.PriceHistory },
  },
  properties: {},
  events: {},
});

export type Client = Service.Client<(typeof Contract)['shape']>;
