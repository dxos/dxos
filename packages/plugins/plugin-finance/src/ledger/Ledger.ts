//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { Database, Feed, Filter, Obj, Query, type Ref, type Type } from '@dxos/echo';
import { EID } from '@dxos/keys';

import { Finance } from '#types';

//
// Identity
//

/** The object id a reference points at; reference URIs may be relative or absolute, so they compare by id. */
export const targetId = (ref: { readonly uri: string }): string => {
  const parsed = EID.tryParse(ref.uri);
  return (parsed && EID.getEntityId(parsed)) ?? ref.uri;
};

//
// Foreign-key dedupe
//

/** The identity of a foreign key, for dedupe. */
export const keyId = (key: { readonly source: string; readonly id: string }): string => `${key.source}|${key.id}`;

/** The foreign keys of an object, as {@link keyId}s. */
export const keysOf = (object: Obj.Unknown | Obj.Snapshot): string[] => Obj.getMeta(object).keys.map(keyId);

/** The items of one type a feed holds; with no feed, the space's objects of that type. */
export const items = <T extends Type.AnyObj>(
  feed: Feed.Feed | undefined,
  type: T,
): Effect.Effect<Type.InstanceType<T>[], never, Database.Service> =>
  (feed ? Feed.query(feed, Filter.type(type)).run : Database.query(Filter.type(type)).run).pipe(
    Effect.map((found) => [...found]),
  );

/** The space feed a source writes to (kind {@link Finance.feedKind}), if it exists. */
export const findFeed = (source: string): Effect.Effect<Feed.Feed | undefined, never, Database.Service> =>
  Database.query(Filter.type(Feed.Feed)).run.pipe(
    Effect.map((feeds) => feeds.find((feed) => feed.kind === Finance.feedKind(source))),
  );

/** The space feed a source writes to (kind {@link Finance.feedKind}), created on first use. */
export const feedFor = (source: string): Effect.Effect<Feed.Feed, never, Database.Service> =>
  Effect.gen(function* () {
    const existing = yield* findFeed(source);
    if (existing) {
      return existing;
    }
    return yield* Database.add(Feed.make({ name: source, kind: Finance.feedKind(source) }));
  });

/**
 * Appends the items whose foreign key the feed does not hold yet, so a rerun of an import adds only what is new.
 * With no feed the items are added to the space. `alsoKeyedBy` names further identities an item is a duplicate under
 * (the same story under another link). Items without a foreign key are dropped. Returns how many were added.
 */
export const appendNew = Effect.fn('Ledger.appendNew')(function* <T extends Type.AnyObj>(
  feed: Feed.Feed | undefined,
  type: T,
  candidates: ReadonlyArray<Type.InstanceType<T>>,
  alsoKeyedBy: (item: Type.InstanceType<T>) => string[] = () => [],
) {
  const identities = (item: Type.InstanceType<T>) => [...keysOf(item), ...alsoKeyedBy(item)];
  const known = new Set((yield* items(feed, type)).flatMap(identities));
  const fresh = candidates.filter((item) => {
    if (keysOf(item).length === 0) {
      return false;
    }
    const ids = identities(item);
    if (ids.some((id) => known.has(id))) {
      return false;
    }
    ids.forEach((id) => known.add(id));
    return true;
  });
  if (feed) {
    for (let start = 0; start < fresh.length; start += 200) {
      yield* Feed.append(feed, fresh.slice(start, start + 200));
    }
  } else {
    for (const item of fresh) {
      yield* Database.add<Obj.Unknown>(item);
    }
  }
  yield* Database.flush();
  return fresh.length;
});

/**
 * A content identity for a transaction whose source gives it no id of its own: two rows on the same day, of the same
 * kind and amount, for the same security and counterparty, in the same account, are the same transaction.
 */
export const transactionIdentity = (
  transaction: Pick<
    Finance.Transaction,
    'kind' | 'date' | 'amount' | 'currency' | 'symbol' | 'quantity' | 'counterparty'
  > & { readonly account?: { readonly uri: string } },
): string =>
  [
    transaction.account ? targetId(transaction.account) : '',
    transaction.date.slice(0, 10),
    transaction.kind,
    transaction.amount.toFixed(2),
    transaction.currency.toUpperCase(),
    transaction.symbol?.toUpperCase() ?? '',
    transaction.quantity ?? '',
    transaction.counterparty?.toLowerCase().trim() ?? '',
  ].join('|');

/**
 * Appends transactions not yet recorded, by foreign key. A row whose source gives it no id is keyed by
 * {@link transactionIdentity} by its importer; content is never a second identity, since two identical fills on one day
 * with distinct trade ids are two transactions.
 */
export const appendTransactions = (
  feed: Feed.Feed | undefined,
  candidates: ReadonlyArray<Finance.Transaction>,
): Effect.Effect<number, never, Database.Service> => appendNew(feed, Finance.Transaction, candidates);

//
// Accounts
//

/** The foreign key an account is found by: its institution and number (or name, when it has none). */
export const accountKey = (account: {
  readonly institution: string;
  readonly number?: string;
  readonly name: string;
}) => ({
  source: account.institution.toLowerCase(),
  id: account.number ?? account.name,
});

/** What {@link findOrCreateAccount} makes an account from: its fields, and optionally the key to find it by. */
export type AccountProps = Obj.MakeProps<typeof Finance.Account> & { readonly key?: Finance.ForeignKey };

/**
 * Finds the account keyed like `props` — within `portfolio` when one is given, since one institution account can sit in
 * two portfolios — else creates it, as a child of the portfolio.
 */
export const findOrCreateAccount = Effect.fn('findOrCreateAccount')(function* (
  props: AccountProps,
  portfolio?: Finance.Portfolio,
): Effect.fn.Return<Finance.Account, never, Database.Service> {
  const { key = accountKey(props), ...fields } = props;
  const keyed = Filter.foreignKeys(Finance.Account, [key]);
  const inPortfolio = <F extends Filter.Any>(filter: F) =>
    portfolio ? Filter.and(filter, Filter.childOf(portfolio, { transitive: false })) : filter;
  const [existing] = yield* Database.query(Query.select(inPortfolio(keyed))).run;
  if (existing) {
    return existing;
  }
  // An account made by hand carries no foreign key, so it is matched on the fields the key is derived from.
  const sameKey = (account: Finance.Account) => {
    const derived = accountKey(account);
    return derived.source === key.source && derived.id === key.id;
  };
  const unkeyed = (yield* Database.query(Query.select(inPortfolio(Filter.type(Finance.Account)))).run).find(sameKey);
  if (unkeyed) {
    return unkeyed;
  }
  return yield* Database.add(
    Obj.make(Finance.Account, {
      [Obj.Meta]: { keys: [{ ...key }] },
      ...(portfolio ? { [Obj.Parent]: portfolio } : {}),
      ...fields,
    }),
  );
});

//
// Holdings and allocation
//

/** One instrument's open position, summed over its open lots. */
export type Holding = {
  readonly instrument: Ref.Ref<Finance.Instrument>;
  readonly symbol: string;
  readonly quantity: number;
  /** Market value in the holding's own currency. */
  readonly value: number;
  readonly costBasis?: number;
  readonly unrealizedPnl?: number;
  readonly currency: string;
  /** Market value in the portfolio's base currency. */
  readonly baseValue: number;
  readonly lots: number;
};

const sumDefined = (values: ReadonlyArray<number | undefined>): number | undefined =>
  values.some((value) => value !== undefined)
    ? values.reduce<number>((total, value) => total + (value ?? 0), 0)
    : undefined;

/** Open lots summed per instrument, largest base value first. Closed lots (with a `sold` date) are skipped. */
export const holdings = (lots: ReadonlyArray<Finance.Lot>, baseCurrency?: string): Holding[] => {
  const groups = new Map<string, Finance.Lot[]>();
  for (const lot of lots) {
    if (lot.sold) {
      continue;
    }
    const id = targetId(lot.instrument);
    groups.set(id, [...(groups.get(id) ?? []), lot]);
  }
  return [...groups.values()]
    .map((group): Holding => {
      const [first] = group;
      const currency = first.currency ?? baseCurrency ?? 'USD';
      const value = group.reduce((total, lot) => total + (lot.value ?? (lot.markPrice ?? 0) * lot.quantity), 0);
      const baseValue = group.reduce(
        (total, lot) =>
          total +
          (lot.value ?? (lot.markPrice ?? 0) * lot.quantity) * (currency === baseCurrency ? 1 : (lot.fxRate ?? 1)),
        0,
      );
      return {
        instrument: first.instrument,
        symbol: first.symbol,
        quantity: group.reduce((total, lot) => total + lot.quantity, 0),
        value,
        costBasis: sumDefined(group.map((lot) => lot.costBasis)),
        unrealizedPnl: sumDefined(group.map((lot) => lot.unrealizedPnl)),
        currency,
        baseValue,
        lots: group.length,
      };
    })
    .sort((left, right) => right.baseValue - left.baseValue);
};

/** The lots that belong to a portfolio. */
export const lotsOf = (portfolio: Finance.Portfolio): Effect.Effect<Finance.Lot[], never, Database.Service> =>
  Database.query(
    Query.select(Filter.and(Filter.type(Finance.Lot), Filter.childOf(portfolio, { transitive: false }))),
  ).run.pipe(Effect.map((found) => [...found]));
