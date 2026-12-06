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

const words = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * An institution's name for comparison: case, whitespace, punctuation and parenthetical suffixes dropped, since
 * documents of one institution spell it differently (`WOOD Retail Investments a.s. (Portu)` and without the suffix).
 */
export const normalizeInstitution = (institution: string): string =>
  words(institution.replace(/\([^)]*\)/g, ' ')) || words(institution);

/** An account name for comparison: case, whitespace and punctuation dropped. */
export const normalizeAccountName = (name: string): string => words(name);

/** An account number for comparison: case and separators dropped, mask characters kept (`****1234`). */
export const normalizeAccountNumber = (number: string): string =>
  number
    .toLowerCase()
    .replace(/[•·]/g, '*')
    .replace(/[\s\-_./]+/g, '');

/** What {@link findOrCreateAccount} makes an account from: its fields, and optionally the key to find it by. */
export type AccountProps = Obj.MakeProps<typeof Finance.Account> & { readonly key?: Finance.ForeignKey };

export type ResolveAccountOptions = {
  /**
   * Also find an account carrying the key under another portfolio, for a connector whose account was moved out of
   * the portfolio it syncs into.
   */
  readonly acrossPortfolios?: boolean;
};

const ENRICHABLE = ['number', 'institution', 'currency', 'kind'] as const;
type Enrichable = (typeof ENRICHABLE)[number];

export type ResolvedAccount = {
  readonly account: Finance.Account;
  readonly created: boolean;
  /** Fields a match lacked that `props` supplied. */
  readonly enriched: readonly Enrichable[];
  /** Why a created account may duplicate an existing one. */
  readonly warnings: readonly string[];
};

/**
 * Finds the account `props` names — within `portfolio` when one is given, since one institution account can sit in
 * two portfolios — else creates it, as a child of the portfolio. In order: by foreign key; by number alone, whatever
 * the institution is called; by normalized institution and name when either side has no number. A match gains the
 * number and other fields it lacked instead of a second account being made, since a document that states more than
 * the last one names the same account.
 */
export const resolveAccount = Effect.fn('resolveAccount')(function* (
  props: AccountProps,
  portfolio?: Finance.Portfolio,
  options: ResolveAccountOptions = {},
): Effect.fn.Return<ResolvedAccount, never, Database.Service> {
  const { key = accountKey(props), ...fields } = props;
  const keyed = Filter.foreignKeys(Finance.Account, [key]);
  const inPortfolio = <F extends Filter.Any>(filter: F) =>
    portfolio ? Filter.and(filter, Filter.childOf(portfolio, { transitive: false })) : filter;

  const enrich = (account: Finance.Account): ResolvedAccount => {
    const missing = ENRICHABLE.filter((field) => !account[field] && fields[field]);
    const hasKey = Obj.getMeta(account).keys.some((existing) => keyId(existing) === keyId(key));
    if (missing.length > 0 || !hasKey) {
      Obj.update(account, (account) => {
        if (missing.includes('number')) {
          account.number = fields.number;
        }
        if (missing.includes('institution')) {
          account.institution = fields.institution;
        }
        if (missing.includes('currency')) {
          account.currency = fields.currency;
        }
        if (missing.includes('kind')) {
          account.kind = fields.kind;
        }
        // The key it was found without finds it directly next time.
        if (!hasKey) {
          Obj.getMeta(account).keys.push({ ...key });
        }
      });
    }
    return { account, created: false, enriched: missing, warnings: [] };
  };

  const [existing] = yield* Database.query(Query.select(inPortfolio(keyed))).run;
  if (existing) {
    return enrich(existing);
  }
  if (options.acrossPortfolios && portfolio) {
    const [elsewhere] = yield* Database.query(Query.select(keyed)).run;
    if (elsewhere) {
      return enrich(elsewhere);
    }
  }

  const candidates = yield* Database.query(Query.select(inPortfolio(Filter.type(Finance.Account)))).run;
  const institution = normalizeInstitution(fields.institution);
  const name = normalizeAccountName(fields.name);
  const number = fields.number ? normalizeAccountNumber(fields.number) : undefined;
  const numberOf = (account: Finance.Account) => (account.number ? normalizeAccountNumber(account.number) : undefined);
  const sameInstitution = (account: Finance.Account) => normalizeInstitution(account.institution) === institution;
  const sameName = (account: Finance.Account) => normalizeAccountName(account.name) === name;

  if (number) {
    const numbered = candidates.filter((account) => numberOf(account) === number);
    const match = numbered.find(sameInstitution) ?? numbered[0];
    if (match) {
      return enrich(match);
    }
  }
  // A number on both sides that differs tells two accounts apart; on one side only it is the same account stated more fully.
  const named = candidates.find(
    (account) => sameInstitution(account) && sameName(account) && (!number || !numberOf(account)),
  );
  if (named) {
    return enrich(named);
  }

  // Every account in the space, since a look-alike under another portfolio is as likely a fork as one beside it.
  const others = portfolio ? yield* Database.query(Filter.type(Finance.Account)).run : candidates;
  const describe = (account: Finance.Account) => {
    const parent = Obj.getParent(account);
    const where = Finance.isPortfolio(parent) ? ` in portfolio "${parent.name ?? parent.id}"` : '';
    return `"${account.name}" (${account.institution}${account.number ? `, ${account.number}` : ''})${where}`;
  };
  const warnings = others.flatMap((other) => {
    if (number && numberOf(other) === number) {
      return [`Created an account that shares its number ${fields.number} with existing account ${describe(other)}.`];
    }
    return sameName(other) ? [`Created an account that shares its name with existing account ${describe(other)}.`] : [];
  });

  const account = yield* Database.add(
    Obj.make(Finance.Account, {
      [Obj.Meta]: { keys: [{ ...key }] },
      ...(portfolio ? { [Obj.Parent]: portfolio } : {}),
      ...fields,
    }),
  );
  return { account, created: true, enriched: [], warnings };
});

/** {@link resolveAccount}, for callers that need only the account. */
export const findOrCreateAccount = (
  props: AccountProps,
  portfolio?: Finance.Portfolio,
  options?: ResolveAccountOptions,
): Effect.Effect<Finance.Account, never, Database.Service> =>
  resolveAccount(props, portfolio, options).pipe(Effect.map(({ account }) => account));

//
// Orphaned rows
//

/**
 * Splits feed rows into those that count and the orphans: rows whose account no longer exists, left behind when a
 * duplicate account was deleted. A row that names no account counts.
 */
export const withoutOrphans = <T extends { readonly account?: { readonly uri: string } }>(
  rows: readonly T[],
  liveAccounts: ReadonlySet<string>,
): { readonly rows: T[]; readonly orphaned: T[] } => {
  const kept: T[] = [];
  const orphaned: T[] = [];
  for (const row of rows) {
    (row.account === undefined || liveAccounts.has(targetId(row.account)) ? kept : orphaned).push(row);
  }
  return { rows: kept, orphaned };
};

/** A portfolio feed's transactions and valuations, with the rows whose account no longer exists set apart. */
export const historyOf = Effect.fn('Ledger.historyOf')(function* (portfolio: Finance.Portfolio) {
  const feed = yield* Database.load(portfolio.feed);
  const live = new Set((yield* Database.query(Filter.type(Finance.Account)).run).map((account) => account.id));
  const transactions = withoutOrphans(yield* items(feed, Finance.Transaction), live);
  const valuations = withoutOrphans(yield* items(feed, Finance.Valuation), live);
  return {
    feed,
    transactions: transactions.rows,
    valuations: valuations.rows,
    orphaned: { transactions: transactions.orphaned, valuations: valuations.orphaned },
  };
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
