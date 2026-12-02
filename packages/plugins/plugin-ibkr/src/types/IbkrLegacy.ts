//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Feed, Obj, Ref, Type } from '@dxos/echo';

// Schemas the plugin stored before the finance model moved to plugin-finance, kept only so migrations can read
// objects written with them. Their storage shape is unchanged; the UI annotations are dropped, since nothing
// offers them anymore.

/** The feed kind legacy portfolios' feeds carry. */
export const LEGACY_FEED_KIND = 'org.dxos.plugin.ibkr';

export const AssetClass = Schema.Literals(['stock', 'etf', 'mutual_fund', 'adr', 'reit', 'warrant', 'other']);
export type AssetClass = Schema.Schema.Type<typeof AssetClass>;

export class Instrument extends Type.makeObject<Instrument>(DXN.make('org.dxos.type.ibkr.Instrument', '0.1.0'))(
  Schema.Struct({
    name: Schema.String.pipe(Schema.annotate({ title: 'Name' })),
    symbol: Schema.String.pipe(Schema.annotate({ title: 'Symbol' })),
    exchange: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Exchange' }))),
    assetClass: Schema.optional(AssetClass.pipe(Schema.annotate({ title: 'Asset class' }))),
    currency: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Currency' }))),
    sector: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Sector' }))),
    industry: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Industry' }))),
    country: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Country' }))),
    description: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Description' }))),
  }).pipe(
    Annotation.LabelAnnotation.set(['symbol', 'name']),
    Annotation.IconAnnotation.set({ icon: 'ph--chart-line-up--regular', hue: 'blue' }),
  ),
) {}

export const Portfolio = Schema.Struct({
  name: Schema.String.pipe(Schema.optional),
  feed: Ref.Ref(Feed.Feed).pipe(Annotation.SetParent.set()),
}).pipe(
  Annotation.IconAnnotation.set({ icon: 'ph--chart-line--regular', hue: 'green' }),
  Type.makeObject(DXN.make('org.dxos.type.ibkr.Portfolio', '0.1.0')),
);
export type Portfolio = Type.InstanceType<typeof Portfolio>;

/** Creates a legacy Portfolio with its feed, as the plugin did before the migration. */
export const makePortfolio = (props: Omit<Obj.MakeProps<typeof Portfolio>, 'feed'> = {}): Portfolio => {
  const feed = Feed.make({ name: 'Interactive Brokers', kind: LEGACY_FEED_KIND });
  return Obj.make(Portfolio, { feed: Ref.make(feed), ...props });
};

export class Lot extends Type.makeObject<Lot>(DXN.make('org.dxos.type.ibkr.Lot', '0.1.0'))(
  Schema.Struct({
    portfolio: Ref.Ref(Portfolio),
    instrument: Ref.Ref(Instrument),
    symbol: Schema.String.pipe(Schema.annotate({ title: 'Symbol' })),
    quantity: Schema.Number.pipe(Schema.annotate({ title: 'Quantity' })),
    acquired: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Acquired' }))),
    sold: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Sold' }))),
    costBasis: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Cost basis' }))),
    markPrice: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Mark price' }))),
    value: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Value' }))),
    proceeds: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Proceeds' }))),
    unrealizedPnl: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Unrealized P/L' }))),
    realizedPnl: Schema.optional(Schema.Number.pipe(Schema.annotate({ title: 'Realized P/L' }))),
    currency: Schema.optional(Schema.String.pipe(Schema.annotate({ title: 'Currency' }))),
  }).pipe(
    Annotation.LabelAnnotation.set(['symbol', 'quantity']),
    Annotation.IconAnnotation.set({ icon: 'ph--stack--regular', hue: 'amber' }),
  ),
) {}
