//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';

import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Filter, Query, Ref } from '@dxos/echo';

import { CompanyOperation, Finance } from '#types';

import * as Ledger from '../ledger/Ledger.ts';

/** The space-wide feed (`Finance.feedKind`) closes were cached in before each instrument owned a feed. */
export const LEGACY_PRICE_HISTORY_FEED = 'price-history';

/** One daily close. */
export type Close = { readonly date: string; readonly close: number };

/** A listing to keep cached: the instrument, whose feed takes its closes, and the first day wanted. */
export type Listing = {
  readonly instrument: Finance.Instrument;
  readonly from: string;
};

/** A currency pair to keep cached: `pair` is both codes (`PLNUSD`), `symbol` the provider's (`PLNUSD=X`). */
export type FxPair = {
  readonly pair: string;
  readonly symbol: string;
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

/** The id of the instrument whose feed holds a cached close. */
const instrumentOf = (observation: Finance.Observation): string | undefined =>
  observation.kind === 'price' ? observation.labels.instrument : undefined;

/** Cached closes by instrument id, oldest first, from the instruments' price observations. */
export const seriesOf = (observations: Iterable<Finance.Observation>): Map<string, Close[]> => {
  const series = new Map<string, Close[]>();
  for (const observation of observations) {
    const instrument = instrumentOf(observation);
    const close = observation.values.close;
    if (!instrument || close === undefined) {
      continue;
    }
    const closes = series.get(instrument) ?? [];
    closes.push({ date: observation.date.slice(0, 10), close });
    series.set(instrument, closes);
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

/** The quote currency each instrument was priced in, by instrument id, from its closes' `labels.currency`. */
export const currenciesOf = (observations: Iterable<Finance.Observation>): Map<string, string> => {
  const currencies = new Map<string, string>();
  for (const observation of observations) {
    const instrument = instrumentOf(observation);
    const currency = observation.labels.currency;
    if (instrument && currency) {
      currencies.set(instrument, currency);
    }
  }
  return currencies;
};

/** Cached closes and quote currencies by instrument id, and the FX series by pair symbol (`PLNUSD=X`). */
export type PriceBook = {
  readonly closes: ReadonlyMap<string, readonly Close[]>;
  readonly currencies: ReadonlyMap<string, string>;
  readonly fx: ReadonlyMap<string, readonly Close[]>;
};

/** A price book from the price observations of the given instruments' feeds. */
export const bookOf = (
  observations: readonly Finance.Observation[],
  instruments: readonly Finance.Instrument[],
): PriceBook => {
  const closes = seriesOf(observations);
  return {
    closes,
    currencies: currenciesOf(observations),
    fx: new Map(
      instruments.flatMap((instrument): [string, readonly Close[]][] => {
        const series = Finance.isFxInstrument(instrument) ? closes.get(instrument.id) : undefined;
        return series ? [[instrument.symbol, series]] : [];
      }),
    ),
  };
};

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

/** The pair a provider's FX symbol names (`PLNUSD=X` → `PLNUSD`), or undefined for any other symbol. */
export const fxPairOf = (symbol: string): string | undefined => /^([A-Z]{6})=X$/.exec(symbol.trim())?.[1];

/**
 * The FX pairs that convert every currency a portfolio uses into its base: one pair per currency and base, wanted
 * from the earliest day any portfolio needing it is wanted from.
 */
export const fxPairs = (
  portfolios: readonly { readonly base: string; readonly from: string; readonly currencies: Iterable<string> }[],
): FxPair[] => {
  const pairs = new Map<string, string>();
  for (const { base, from, currencies } of portfolios) {
    const to = majorUnit(base).currency;
    for (const code of currencies) {
      const currency = majorUnit(code).currency;
      if (currency === to) {
        continue;
      }
      const pair = `${currency}${to}`;
      const known = pairs.get(pair);
      if (known === undefined || from < known) {
        pairs.set(pair, from);
      }
    }
  }
  return [...pairs.entries()].map(([pair, from]) => ({ pair, symbol: `${pair}=X`, from }));
};

/**
 * The rate converting one unit of `currency` into `base` on `date`, carried forward over days without a close; from
 * the direct pair, else the inverse of the reverse pair. Undefined when the cache holds neither.
 */
export const rateOn = (fx: PriceBook['fx'], currency: string, base: string, date: string): number | undefined => {
  const from = majorUnit(currency);
  const to = majorUnit(base);
  if (from.currency === to.currency) {
    return from.factor / to.factor;
  }
  const direct = closeOn(fx.get(fxSymbol(from.currency, to.currency)) ?? [], date);
  if (direct !== undefined) {
    return (direct * from.factor) / to.factor;
  }
  const inverse = closeOn(fx.get(fxSymbol(to.currency, from.currency)) ?? [], date);
  return inverse ? from.factor / (inverse * to.factor) : undefined;
};

//
// Effects
//

/** ISO day of the clock, UTC. */
export const today: Effect.Effect<string> = Clock.currentTimeMillis.pipe(
  Effect.map((millis) => new Date(millis).toISOString().slice(0, 10)),
);

/** Every transaction in the space: those of every account's feed, read in one query. */
export const allTransactions = Effect.fn('PriceCache.allTransactions')(function* () {
  const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
  const feeds = (yield* Effect.forEach(accounts, Ledger.feedsOf)).flat();
  return feeds.length === 0
    ? []
    : [...(yield* Database.query(Query.select(Filter.type(Finance.Transaction)).from(feeds)).run)];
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
    return from !== undefined && instrument.symbol?.trim() && instrument.assetClass !== 'cash'
      ? [{ instrument, from }]
      : [];
  });
});

/**
 * The FX listings the space's portfolios need, as the pairs' instruments (made when missing): each currency its transactions, accounts, lots and held instruments'
 * cached quotes use, against the portfolio's base (USD when unset), from its first transaction.
 */
export const heldFxListings = Effect.fn('PriceCache.heldFxListings')(function* (fallback: string) {
  const portfolios = yield* Database.query(Filter.type(Finance.Portfolio)).run;
  const instruments = yield* Database.query(Filter.type(Finance.Instrument)).run;
  const book = yield* load(instruments);
  const instrumentsById = new Map(instruments.map((instrument) => [instrument.id, instrument]));
  const needs = yield* Effect.forEach(portfolios, (portfolio) =>
    Effect.gen(function* () {
      const transactions = yield* Ledger.items(portfolio, Finance.Transaction);
      const accounts = yield* Ledger.accountsOf(portfolio);
      const lots = yield* Ledger.lotsOf(portfolio);
      const instrumentIds = new Set([
        ...transactions.flatMap((transaction) =>
          transaction.instrument ? [Ledger.targetId(transaction.instrument)] : [],
        ),
        ...lots.map((lot) => Ledger.targetId(lot.instrument)),
      ]);
      const quoted = [...instrumentIds].flatMap((id) => {
        const instrument = instrumentsById.get(id);
        const currency = instrument && (book.currencies.get(instrument.id) ?? instrument.currency);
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
  return yield* Effect.forEach(fxPairs(needs), ({ pair, from }) =>
    fxInstrument(pair).pipe(Effect.map((instrument): Listing => ({ instrument, from }))),
  );
});

/** The instrument of a currency pair (`PLNUSD`), found by its `fx` foreign key and made when the space has none. */
export const fxInstrument = Effect.fn('PriceCache.fxInstrument')(function* (pair: string) {
  const [existing] = yield* Database.query(
    Query.select(Filter.foreignKeys(Finance.Instrument, [{ source: Finance.FX_SOURCE, id: pair }])),
  ).run;
  if (existing) {
    return existing;
  }
  return yield* Database.add(
    Finance.makeInstrument({
      keys: [{ source: Finance.FX_SOURCE, id: pair }],
      name: `${pair.slice(0, 3)}/${pair.slice(3)}`,
      symbol: `${pair}=X`,
      assetClass: 'fx',
      currency: pair.slice(3),
    }),
  );
});

/** The feeds that exist for the given instruments, without making any. */
const feedsOf = Effect.fn('PriceCache.feedsOf')(function* (instruments: readonly Finance.Instrument[]) {
  const feeds = yield* Effect.forEach(instruments, (instrument) =>
    instrument.feed
      ? Database.load(instrument.feed).pipe(
          Effect.map((feed) => [feed]),
          Effect.catchTag('EntityNotFoundError', () => Effect.succeed([])),
        )
      : Effect.succeed([]),
  );
  return feeds.flat();
});

/** The cached closes in the given instruments' feeds, read in one query however many instruments there are. */
const observationsOf = Effect.fn('PriceCache.observationsOf')(function* (instruments: readonly Finance.Instrument[]) {
  const feeds = yield* feedsOf(instruments);
  return feeds.length === 0
    ? []
    : [...(yield* Database.query(Query.select(Filter.type(Finance.Observation)).from(feeds)).run)];
});

/**
 * The cached closes of the given instruments — every instrument of the space when none are given — with each one's
 * quote currency and the FX series; empty before the first refresh.
 */
export const load = Effect.fn('PriceCache.load')(function* (given?: readonly Finance.Instrument[]) {
  const instruments = given ?? (yield* Database.query(Filter.type(Finance.Instrument)).run);
  return bookOf(yield* observationsOf(instruments), instruments);
});

/** One close as stored in an instrument's feed. */
const makeClose = (
  instrument: Finance.Instrument,
  fields: { readonly key: Finance.ForeignKey; readonly symbol: string; readonly date: string; readonly close: number },
  currency: string | undefined,
): Finance.Observation =>
  Finance.makeObservation({
    key: fields.key,
    kind: 'price',
    symbol: fields.symbol,
    date: fields.date,
    values: { close: fields.close },
    labels: { instrument: instrument.id, ...(currency ? { currency } : {}) },
  });

/** Appends the closes whose foreign key the instrument's feed does not hold. Returns how many were added. */
const appendCloses = Effect.fn('PriceCache.appendCloses')(function* (
  instrument: Finance.Instrument,
  closes: readonly Finance.Observation[],
  known: Set<string>,
) {
  const fresh = closes.filter((observation) => {
    const ids = Ledger.keysOf(observation);
    if (ids.some((id) => known.has(id))) {
      return false;
    }
    ids.forEach((id) => known.add(id));
    return true;
  });
  if (fresh.length > 0) {
    const feed = yield* Ledger.instrumentFeed(instrument);
    for (let start = 0; start < fresh.length; start += 500) {
      yield* Feed.append(feed, fresh.slice(start, start + 500));
    }
  }
  return fresh.length;
});

/** The foreign keys each instrument's feed holds, by instrument id. */
const knownKeys = (observations: readonly Finance.Observation[]): Map<string, Set<string>> => {
  const known = new Map<string, Set<string>>();
  for (const observation of observations) {
    const instrument = instrumentOf(observation);
    if (instrument) {
      const keys = known.get(instrument) ?? new Set<string>();
      Ledger.keysOf(observation).forEach((key) => keys.add(key));
      known.set(instrument, keys);
    }
  }
  return known;
};

/** What moving the legacy space-wide cache did. */
export type LegacyMigration = { readonly moved: number; readonly dropped: number };

/**
 * Moves the closes of the legacy space-wide feed into the feeds of the instruments they price, then deletes that
 * feed. A symbol's closes move only when exactly one instrument has the symbol — an FX pair's go to the pair's
 * instrument — and are appended, deduplicated by key, before they are removed, so an interrupted run loses nothing.
 * Closes of a symbol that names no instrument, or several, are dropped: the next refresh fetches them again.
 */
export const migrateLegacy = Effect.fn('PriceCache.migrateLegacy')(function* () {
  const legacy = yield* Ledger.findFeed(LEGACY_PRICE_HISTORY_FEED);
  if (!legacy) {
    return { moved: 0, dropped: 0 } satisfies LegacyMigration;
  }
  const rows = (yield* Ledger.items(legacy, Finance.Observation)).filter(
    (observation) => observation.kind === 'price' && observation.symbol !== undefined,
  );
  const bySymbol = new Map<string, Finance.Observation[]>();
  for (const row of rows) {
    const symbol = row.symbol ?? '';
    bySymbol.set(symbol, [...(bySymbol.get(symbol) ?? []), row]);
  }
  const instruments = yield* Database.query(Filter.type(Finance.Instrument)).run;
  const owners = new Map<string, Finance.Instrument[]>();
  for (const instrument of instruments) {
    const symbol = instrument.symbol.trim();
    owners.set(symbol, [...(owners.get(symbol) ?? []), instrument]);
  }
  const known = knownKeys(yield* observationsOf(instruments));
  let moved = 0;
  let dropped = 0;
  for (const [symbol, closes] of bySymbol) {
    const pair = fxPairOf(symbol);
    const candidates = owners.get(symbol) ?? [];
    const owner =
      candidates.length === 1 ? candidates[0] : pair && candidates.length === 0 ? yield* fxInstrument(pair) : undefined;
    if (!owner) {
      dropped += closes.length;
      continue;
    }
    const keys = known.get(owner.id) ?? new Set<string>();
    known.set(owner.id, keys);
    yield* appendCloses(
      owner,
      closes.flatMap((row) => {
        const [key] = Ledger.foreignKeysOf(row);
        const close = row.values.close;
        return key && close !== undefined
          ? [makeClose(owner, { key, symbol, date: row.date, close }, row.labels.currency)]
          : [];
      }),
      keys,
    );
    moved += closes.length;
  }
  yield* Database.flush();
  for (let start = 0; start < rows.length; start += 500) {
    yield* Feed.remove(legacy, rows.slice(start, start + 500));
  }
  yield* Database.remove(legacy);
  yield* Database.flush();
  return { moved, dropped } satisfies LegacyMigration;
});

/**
 * Brings each listing's feed up to yesterday through `op:GetPriceHistory`, one daily fetch per listing that needs
 * one. Only closed days are stored, each keyed by {@link cacheKey}, so a rerun adds only what is new; a listing whose
 * fetch fails is reported and the others still run.
 */
export const refresh = Effect.fn('PriceCache.refresh')(function* (
  listings: readonly Listing[],
  options: { readonly today?: string } = {},
) {
  const day = options.today ?? (yield* today);
  const stored = yield* observationsOf(listings.map((listing) => listing.instrument));
  const known = knownKeys(stored);
  const series = seriesOf(stored);
  const failed: { symbol: string; reason: string }[] = [];

  const fetched = yield* Effect.forEach(
    listings,
    ({ instrument, from }) =>
      Effect.gen(function* () {
        const symbol = instrument.symbol.trim();
        const since = fetchFrom({ from, cached: series.get(instrument.id), today: day });
        if (since === undefined) {
          return { instrument, closes: [] };
        }
        const exit = yield* Effect.exit(
          Operation.invoke(CompanyOperation.GetPriceHistory, { instrument: Ref.make(instrument), symbol, since }),
        );
        if (Exit.isFailure(exit)) {
          failed.push({ symbol, reason: Cause.pretty(exit.cause).split('\n')[0] ?? 'failed' });
          return { instrument, closes: [] };
        }
        const { prices, currency, source } = exit.value;
        const provider = providerKey(source);
        return {
          instrument,
          closes: prices
            .filter((price) => price.date >= since && price.date < day)
            .map((price) =>
              makeClose(
                instrument,
                { key: cacheKey(provider, symbol, price.date), symbol, date: price.date, close: price.close },
                currency,
              ),
            ),
        };
      }),
    { concurrency: 4 },
  );

  let added = 0;
  for (const { instrument, closes } of fetched) {
    const keys = known.get(instrument.id) ?? new Set<string>();
    known.set(instrument.id, keys);
    added += yield* appendCloses(instrument, closes, keys);
  }
  yield* Database.flush();
  return { listings: listings.length, added, failed } satisfies RefreshResult;
});
