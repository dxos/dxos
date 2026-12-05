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

/** The quote currency each cached symbol was priced in, from its closes' `labels.currency`. */
export const currenciesOf = (observations: Iterable<Finance.Observation>): Map<string, string> => {
  const currencies = new Map<string, string>();
  for (const observation of observations) {
    const currency = observation.labels.currency;
    if (observation.kind === 'price' && observation.symbol && currency) {
      currencies.set(observation.symbol, currency);
    }
  }
  return currencies;
};

/** Cached closes and the currency each symbol is quoted in. */
export type PriceBook = {
  readonly closes: ReadonlyMap<string, readonly Close[]>;
  readonly currencies: ReadonlyMap<string, string>;
};

/** A price book from a feed's price observations. */
export const bookOf = (observations: readonly Finance.Observation[]): PriceBook => ({
  closes: seriesOf(observations),
  currencies: currenciesOf(observations),
});

//
// FX
//

/** Quote currencies in minor units (Yahoo quotes London listings in pence), as their major currency and factor. */
const MINOR_UNITS: Readonly<Record<string, { readonly currency: string; readonly factor: number }>> = {
  GBp: { currency: 'GBP', factor: 0.01 },
  GBX: { currency: 'GBP', factor: 0.01 },
  ZAc: { currency: 'ZAR', factor: 0.01 },
  ILA: { currency: 'ILS', factor: 0.01 },
};

/** A currency code as its major currency and the factor that converts an amount in it to that currency. */
export const majorUnit = (currency: string): { readonly currency: string; readonly factor: number } =>
  MINOR_UNITS[currency] ?? { currency: currency.toUpperCase(), factor: 1 };

/** Yahoo's symbol for the price of one `from` in `to`, e.g. `PLNUSD=X`. */
export const fxSymbol = (from: string, to: string): string => `${from}${to}=X`;

/**
 * The FX listings that convert every currency a portfolio uses into its base: one pair per currency and base, wanted
 * from the earliest day any portfolio needing it is wanted from.
 */
export const fxListings = (
  portfolios: readonly { readonly base: string; readonly from: string; readonly currencies: Iterable<string> }[],
): Listing[] => {
  const pairs = new Map<string, string>();
  for (const { base, from, currencies } of portfolios) {
    const to = majorUnit(base).currency;
    for (const code of currencies) {
      const currency = majorUnit(code).currency;
      if (currency === to) {
        continue;
      }
      const symbol = fxSymbol(currency, to);
      const known = pairs.get(symbol);
      if (known === undefined || from < known) {
        pairs.set(symbol, from);
      }
    }
  }
  return [...pairs.entries()].map(([symbol, from]) => ({ symbol, from }));
};

/**
 * The rate converting one unit of `currency` into `base` on `date`, carried forward over days without a close; from
 * the direct pair, else the inverse of the reverse pair. Undefined when the cache holds neither.
 */
export const rateOn = (
  closes: PriceBook['closes'],
  currency: string,
  base: string,
  date: string,
): number | undefined => {
  const from = majorUnit(currency);
  const to = majorUnit(base);
  if (from.currency === to.currency) {
    return from.factor / to.factor;
  }
  const direct = closeOn(closes.get(fxSymbol(from.currency, to.currency)) ?? [], date);
  if (direct !== undefined) {
    return (direct * from.factor) / to.factor;
  }
  const inverse = closeOn(closes.get(fxSymbol(to.currency, from.currency)) ?? [], date);
  return inverse ? from.factor / (inverse * to.factor) : undefined;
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

/**
 * The FX listings the space's portfolios need: each currency its transactions, accounts, lots and held instruments'
 * cached quotes use, against the portfolio's base (USD when unset), from its first transaction.
 */
export const heldFxListings = Effect.fn('PriceCache.heldFxListings')(function* (fallback: string) {
  const portfolios = yield* Database.query(Filter.type(Finance.Portfolio)).run;
  const book = yield* load();
  const instrumentsById = new Map(
    (yield* Database.query(Filter.type(Finance.Instrument)).run).map((instrument) => [instrument.id, instrument]),
  );
  const needs = yield* Effect.forEach(portfolios, (portfolio) =>
    Effect.gen(function* () {
      const transactions = yield* Database.load(portfolio.feed).pipe(
        Effect.flatMap((feed) => Ledger.items(feed, Finance.Transaction)),
        Effect.catchTag('EntityNotFoundError', () => Effect.succeed([])),
      );
      const children = yield* Database.query(Filter.childOf(portfolio, { transitive: false })).run;
      const accounts = children.filter(Finance.isAccount);
      const lots = children.filter(Finance.isLot);
      const instrumentIds = new Set([
        ...transactions.flatMap((transaction) =>
          transaction.instrument ? [Ledger.targetId(transaction.instrument)] : [],
        ),
        ...lots.map((lot) => Ledger.targetId(lot.instrument)),
      ]);
      const quoted = [...instrumentIds].flatMap((id) => {
        const instrument = instrumentsById.get(id);
        const currency = instrument && (book.currencies.get(instrument.symbol) ?? instrument.currency);
        return currency ? [currency] : [];
      });
      const currencies = new Set([
        ...transactions.map((transaction) => transaction.currency),
        ...accounts.flatMap((account) => (account.currency ? [account.currency] : [])),
        ...lots.flatMap((lot) => (lot.currency ? [lot.currency] : [])),
        ...quoted,
      ]);
      const first = transactions.reduce<string | undefined>(
        (earliest, transaction) =>
          earliest === undefined || transaction.date < earliest ? transaction.date.slice(0, 10) : earliest,
        undefined,
      );
      return { base: portfolio.baseCurrency ?? 'USD', from: first ?? fallback, currencies };
    }),
  );
  return fxListings(needs);
});

/** The cached closes of the space, by symbol, with each symbol's quote currency; empty before the first refresh. */
export const load = Effect.fn('PriceCache.load')(function* () {
  const feed = yield* Ledger.findFeed(PRICE_HISTORY_FEED);
  return bookOf(feed ? yield* Ledger.items(feed, Finance.Observation) : []);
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
