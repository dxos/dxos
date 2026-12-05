//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter, Ref } from '@dxos/echo';

import { CompanyOperation, Finance } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

/** The space feed (`Finance.feedKind`) holding cached daily closes. */
export const PRICE_HISTORY_FEED = 'price-history';

/** One daily close. */
export type Close = { readonly date: string; readonly close: number };

/** A listing to keep cached: a provider symbol, the instrument it prices (if any), and the first day wanted. */
export type Listing = {
  readonly symbol: string;
  readonly instrument?: Finance.Instrument;
  readonly from: string;
};

/** What a cache refresh did. */
export type RefreshResult = {
  readonly listings: number;
  readonly added: number;
  readonly failed: readonly { readonly symbol: string; readonly reason: string }[];
};

//
// Pure helpers
//

/** ISO day `days` after `day` (negative goes back). */
export const addDays = (day: string, days: number): string => {
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** The foreign-key source a provider's closes are cached under: its name's first word (`Yahoo Finance` → `yahoo`). */
export const providerKey = (source: string): string => source.trim().split(/\s+/)[0]?.toLowerCase() || 'unknown';

/** The foreign key of one cached close: one per provider, symbol and day, so a refresh never stores a day twice. */
export const cacheKey = (provider: string, symbol: string, date: string): Finance.ForeignKey => ({
  source: provider,
  id: `${symbol}:${date}`,
});

/** Cached closes by symbol, oldest first, from a feed's price observations. */
export const seriesOf = (observations: Iterable<Finance.Observation>): Map<string, Close[]> => {
  const series = new Map<string, Close[]>();
  for (const observation of observations) {
    const close = observation.values.close;
    if (observation.kind !== 'price' || !observation.symbol || close === undefined) {
      continue;
    }
    const closes = series.get(observation.symbol) ?? [];
    closes.push({ date: observation.date.slice(0, 10), close });
    series.set(observation.symbol, closes);
  }
  for (const closes of series.values()) {
    closes.sort((left, right) => left.date.localeCompare(right.date));
  }
  return series;
};

/**
 * The first day to fetch for a listing, or undefined when the cache already covers it. Closed days never change, so a
 * covered listing extends only at its head; one wanted from before its first cached day is fetched from that day, and
 * the days it already holds are skipped on append.
 */
export const fetchFrom = ({
  from,
  cached,
  today,
}: {
  readonly from: string;
  readonly cached?: readonly Close[];
  readonly today: string;
}): string | undefined => {
  const first = cached?.[0]?.date;
  const last = cached?.at(-1)?.date;
  if (first === undefined || last === undefined || from < first) {
    return from < today ? from : undefined;
  }
  const next = addDays(last, 1);
  return next < today ? next : undefined;
};

/** The close on `date`, carried forward from the last trading day before it; undefined before the first close. */
export const closeOn = (closes: readonly Close[], date: string): number | undefined => {
  let low = 0;
  let high = closes.length - 1;
  let found: number | undefined;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (closes[middle].date <= date) {
      found = closes[middle].close;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
};

/**
 * The first day each instrument is wanted from: its earliest transaction, else its earliest lot, else `fallback`.
 * Instruments are keyed by id.
 */
export const firstDays = (
  transactions: readonly { readonly instrument?: string; readonly date: string }[],
  lots: readonly { readonly instrument: string; readonly acquired?: string }[],
  fallback: string,
): Map<string, string> => {
  const days = new Map<string, string>();
  const note = (instrument: string, day: string) => {
    const known = days.get(instrument);
    if (known === undefined || day < known) {
      days.set(instrument, day);
    }
  };
  for (const transaction of transactions) {
    if (transaction.instrument) {
      note(transaction.instrument, transaction.date.slice(0, 10));
    }
  }
  for (const lot of lots) {
    note(lot.instrument, lot.acquired?.slice(0, 10) ?? fallback);
  }
  return days;
};

//
// Effects
//

/** ISO day of the clock, UTC. */
export const today: Effect.Effect<string> = Clock.currentTimeMillis.pipe(
  Effect.map((millis) => new Date(millis).toISOString().slice(0, 10)),
);

/** Every transaction in the space: those in each portfolio's feed and those added to the space itself. */
export const allTransactions = Effect.fn('PriceCache.allTransactions')(function* () {
  const portfolios = yield* Database.query(Filter.type(Finance.Portfolio)).run;
  const inFeeds = yield* Effect.forEach(portfolios, (portfolio) =>
    Database.load(portfolio.feed).pipe(
      Effect.flatMap((feed) => Ledger.items(feed, Finance.Transaction)),
      Effect.catchTag('EntityNotFoundError', () => Effect.succeed([])),
    ),
  );
  const inSpace = yield* Ledger.items(undefined, Finance.Transaction);
  return [...inFeeds.flat(), ...inSpace];
});

/** The instruments the space holds or held, each with the first day its prices are wanted from. */
export const heldListings = Effect.fn('PriceCache.heldListings')(function* (fallback: string) {
  const instruments = yield* Database.query(Filter.type(Finance.Instrument)).run;
  const transactions = yield* allTransactions();
  const lots = yield* Database.query(Filter.type(Finance.Lot)).run;
  const days = firstDays(
    transactions.map((transaction) => ({
      date: transaction.date,
      ...(transaction.instrument ? { instrument: Ledger.targetId(transaction.instrument) } : {}),
    })),
    lots.map((lot) => ({
      instrument: Ledger.targetId(lot.instrument),
      ...(lot.acquired ? { acquired: lot.acquired } : {}),
    })),
    fallback,
  );
  return instruments.flatMap((instrument): Listing[] => {
    const from = days.get(instrument.id);
    const symbol = instrument.symbol?.trim();
    return from !== undefined && symbol && instrument.assetClass !== 'cash' ? [{ symbol, instrument, from }] : [];
  });
});

/** The cached closes of the space, by symbol. */
export const load = Effect.fn('PriceCache.load')(function* () {
  const feed = yield* Ledger.feedFor(PRICE_HISTORY_FEED);
  return seriesOf(yield* Ledger.items(feed, Finance.Observation));
});

/**
 * Brings the cache up to yesterday for each listing through `op:GetPriceHistory`, one daily fetch per listing that
 * needs one. Only closed days are stored, each keyed by {@link cacheKey}, so a rerun adds only what is new; a listing
 * whose fetch fails is reported and the others still run.
 */
export const refresh = Effect.fn('PriceCache.refresh')(function* (
  listings: readonly Listing[],
  options: { readonly today?: string } = {},
) {
  const day = options.today ?? (yield* today);
  const feed = yield* Ledger.feedFor(PRICE_HISTORY_FEED);
  const stored = yield* Ledger.items(feed, Finance.Observation);
  const known = new Set(stored.flatMap(Ledger.keysOf));
  const series = seriesOf(stored);
  const failed: { symbol: string; reason: string }[] = [];

  const fetched = yield* Effect.forEach(
    listings,
    (listing) =>
      Effect.gen(function* () {
        const since = fetchFrom({ from: listing.from, cached: series.get(listing.symbol), today: day });
        if (since === undefined) {
          return [];
        }
        const exit = yield* Effect.exit(
          Operation.invoke(CompanyOperation.GetPriceHistory, {
            ...(listing.instrument ? { instrument: Ref.make(listing.instrument) } : {}),
            symbol: listing.symbol,
            since,
          }),
        );
        if (Exit.isFailure(exit)) {
          failed.push({ symbol: listing.symbol, reason: Cause.pretty(exit.cause).split('\n')[0] ?? 'failed' });
          return [];
        }
        const { prices, currency, source } = exit.value;
        const provider = providerKey(source);
        return prices
          .filter((price) => price.date >= since && price.date < day)
          .map((price) =>
            Finance.makeObservation({
              key: cacheKey(provider, listing.symbol, price.date),
              kind: 'price',
              symbol: listing.symbol,
              date: price.date,
              values: { close: price.close },
              labels: currency ? { currency } : {},
            }),
          );
      }),
    { concurrency: 4 },
  );

  const fresh = fetched.flat().filter((observation) => {
    const ids = Ledger.keysOf(observation);
    if (ids.some((id) => known.has(id))) {
      return false;
    }
    ids.forEach((id) => known.add(id));
    return true;
  });
  for (let start = 0; start < fresh.length; start += 500) {
    yield* Feed.append(feed, fresh.slice(start, start + 500));
  }
  yield* Database.flush();
  return { listings: listings.length, added: fresh.length, failed } satisfies RefreshResult;
});
