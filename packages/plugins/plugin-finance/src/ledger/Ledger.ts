//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { Collection, Database, Feed, Filter, Obj, Query, Ref, type Type } from '@dxos/echo';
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

/** Sources of the keys ECHO stamps on a feed item (its position, block and branch), which name no origin. */
const SYSTEM_KEY_PREFIX = 'org.dxos.key.';

/** The foreign keys of an object: the keys naming its origin, without those ECHO stamps on a feed item. */
export const foreignKeysOf = (object: Obj.Unknown | Obj.Snapshot): Finance.ForeignKey[] =>
  Obj.getMeta(object)
    .keys.filter((key) => !key.source.startsWith(SYSTEM_KEY_PREFIX))
    .map(({ source, id }) => ({ source, id }));

/** The foreign keys of an object, as {@link keyId}s. */
export const keysOf = (object: Obj.Unknown | Obj.Snapshot): string[] => foreignKeysOf(object).map(keyId);

/**
 * Where rows are read from or appended to: an account (its own feed), a portfolio (its accounts' feeds, read only), a
 * feed, or with `undefined` the space itself.
 */
export type Source = Finance.Account | Finance.Portfolio | Feed.Feed | undefined;

/** The portfolio's accounts: its child Account objects. */
export const accountsOf = (portfolio: Finance.Portfolio): Effect.Effect<Finance.Account[], never, Database.Service> =>
  Database.query(
    Query.select(Filter.and(Filter.type(Finance.Account), Filter.childOf(portfolio, { transitive: false }))),
  ).run.pipe(Effect.map((found) => [...found]));

/**
 * The account's own feed, which holds its history; made on first use for an account stored before accounts owned
 * feeds, or created without one.
 */
export const accountFeed = Effect.fn('Ledger.accountFeed')(function* (account: Finance.Account) {
  if (account.feed) {
    return yield* Effect.orDie(Database.load(account.feed));
  }
  const feed = yield* Database.add(Finance.makeAccountFeed(account.name));
  Obj.setParent(feed, account);
  Obj.update(account, (account) => {
    account.feed = Ref.make(feed);
  });
  return feed;
});

/** The feed holding an instrument's cached closes, made on first use. */
export const instrumentFeed = Effect.fn('Ledger.instrumentFeed')(function* (instrument: Finance.Instrument) {
  if (instrument.feed) {
    return yield* Effect.orDie(Database.load(instrument.feed));
  }
  const feed = yield* Database.add(Finance.makeInstrumentFeed(instrument.symbol));
  Obj.setParent(feed, instrument);
  Obj.update(instrument, (instrument) => {
    instrument.feed = Ref.make(feed);
  });
  return feed;
});

/**
 * A connector portfolio's store of the raw reports it fetched, made on first use. It holds no history: that is in
 * the accounts' feeds.
 */
export const reportFeed = Effect.fn('Ledger.reportFeed')(function* (portfolio: Finance.Portfolio) {
  if (portfolio.feed) {
    return yield* Effect.orDie(Database.load(portfolio.feed));
  }
  const feed = yield* Database.add(Finance.makeReportFeed(portfolio.name));
  Obj.setParent(feed, portfolio);
  Obj.update(portfolio, (portfolio) => {
    portfolio.feed = Ref.make(feed);
  });
  return feed;
});

/** The feeds that exist for a source, without making any: an account's own, or those of a portfolio's accounts. */
export const feedsOf = Effect.fn('Ledger.feedsOf')(function* (source: Finance.Account | Finance.Portfolio) {
  const accounts = Finance.isAccount(source) ? [source] : yield* accountsOf(source);
  const feeds = yield* Effect.forEach(accounts, (account) =>
    account.feed
      ? Database.load(account.feed).pipe(
          Effect.map((feed) => [feed]),
          Effect.catchTag('EntityNotFoundError', () => Effect.succeed([])),
        )
      : Effect.succeed([]),
  );
  return feeds.flat();
});

/**
 * The items of one type a source holds: an account's, a portfolio's (the union of its accounts' feeds, in one query),
 * a feed's; with no source, the space's objects of that type.
 */
export const items = <T extends Type.AnyObj>(
  source: Source,
  type: T,
): Effect.Effect<Type.InstanceType<T>[], never, Database.Service> =>
  Effect.gen(function* () {
    if (source === undefined) {
      return [...(yield* Database.query(Filter.type(type)).run)];
    }
    if (Finance.isAccount(source) || Finance.isPortfolio(source)) {
      const feeds = yield* feedsOf(source);
      return feeds.length === 0 ? [] : [...(yield* Database.query(Query.select(Filter.type(type)).from(feeds)).run)];
    }
    return [...(yield* Feed.query(source, Filter.type(type)).run)];
  });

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
 * Appends the items whose foreign key the target — an account's feed, or a feed — does not hold yet, so a rerun of an
 * import adds only what is new. With no target the items are added to the space. `alsoKeyedBy` names further identities an item is a duplicate under
 * (the same story under another link). Items without a foreign key are dropped. Returns how many were added.
 */
export const appendNew = Effect.fn('Ledger.appendNew')(function* <T extends Type.AnyObj>(
  target: Finance.Account | Feed.Feed | undefined,
  type: T,
  candidates: ReadonlyArray<Type.InstanceType<T>>,
  alsoKeyedBy: (item: Type.InstanceType<T>) => string[] = () => [],
) {
  const feed = Finance.isAccount(target) ? yield* accountFeed(target) : target;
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
 * Appends an account's transactions not yet recorded, by foreign key. A row whose source gives it no id is keyed by
 * {@link transactionIdentity} by its importer; content is never a second identity, since two identical fills on one day
 * with distinct trade ids are two transactions.
 */
export const appendTransactions = (
  account: Finance.Account,
  candidates: ReadonlyArray<Finance.Transaction>,
): Effect.Effect<number, never, Database.Service> => appendNew(account, Finance.Transaction, candidates);

/** Appends an account's valuations not yet recorded, by foreign key. */
export const appendValuations = (
  account: Finance.Account,
  candidates: ReadonlyArray<Finance.Valuation>,
): Effect.Effect<number, never, Database.Service> => appendNew(account, Finance.Valuation, candidates);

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
    Finance.makeAccount({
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

/** Foreign-key source of the account that takes rows and lots which name none. */
export const UNASSIGNED_SOURCE = 'org.dxos.plugin.finance.unassigned';

/**
 * The account for rows that name none — every row lives in an account's feed — found or made under the portfolio, or
 * in the space when there is none.
 */
export const unassignedAccount = (
  portfolio?: Finance.Portfolio,
): Effect.Effect<Finance.Account, never, Database.Service> =>
  findOrCreateAccount(
    {
      key: { source: UNASSIGNED_SOURCE, id: portfolio?.id ?? 'space' },
      name: 'Unassigned',
      institution: 'Unassigned',
      kind: 'other',
    },
    portfolio,
  );

//
// History
//

/**
 * Moves an account to another portfolio by reparenting it: its feed and lots are its own, so its whole history
 * follows. Returns the portfolio it left, if any.
 */
export const moveAccount = Effect.fn('Ledger.moveAccount')(function* (
  account: Finance.Account,
  target: Finance.Portfolio,
) {
  const parent = Obj.getParent(account);
  const source = Finance.isPortfolio(parent) ? parent : undefined;
  if (source?.id === target.id) {
    return { source, moved: false };
  }
  if (source) {
    yield* migratePortfolio(source);
  }
  Obj.setParent(account, target);
  // A rate to base converts to the base it was recorded under, so it does not survive a move to another base.
  if (source && (source.baseCurrency ?? 'USD') !== (target.baseCurrency ?? 'USD')) {
    const rated = [...(yield* lotsOf(account)), ...(yield* items(account, Finance.Transaction))].filter(
      (row) => row.fxRate !== undefined,
    );
    for (const row of rated) {
      Obj.update(row, (row) => {
        row.fxRate = undefined;
      });
    }
  }
  yield* Database.flush();
  return { source, moved: true };
});

/** Deletes an object, first dropping it from every collection that lists it so none keeps a dangling reference. */
const removeListed = Effect.fn('Ledger.removeListed')(function* (object: Obj.Unknown) {
  const collections = yield* Database.query(Filter.type(Collection.Collection)).run;
  for (const collection of collections) {
    if (collection.objects.some((ref) => targetId(ref) === object.id)) {
      Obj.update(collection, (collection) => {
        collection.objects = collection.objects.filter((ref) => targetId(ref) !== object.id);
      });
    }
  }
  yield* Database.remove(object);
});

/** Why {@link mergePortfolio} left two portfolios as they were. */
export type MergeConflict = 'same-portfolio' | 'connector';

/**
 * Moves everything a portfolio holds into another and deletes it: every account with its history and lots, lots
 * that hang off the portfolio itself, and a connector's binding with its feed of raw reports, so the next sync writes
 * to the target. Two portfolios synced by different connectors are left alone, since a portfolio names one connector.
 */
export const mergePortfolio = Effect.fn('Ledger.mergePortfolio')(function* (
  source: Finance.Portfolio,
  target: Finance.Portfolio,
) {
  const conflict: MergeConflict | undefined =
    source.id === target.id
      ? 'same-portfolio'
      : source.connector && target.connector && source.connector !== target.connector
        ? 'connector'
        : undefined;
  if (conflict) {
    return { merged: false, conflict, accounts: 0, lots: 0 };
  }
  // Legacy history first: the source's may make an `Unassigned` account to move, and the target's feed is replaced.
  yield* migratePortfolio(source);
  yield* migratePortfolio(target);
  const accounts = yield* accountsOf(source);
  for (const account of accounts) {
    yield* moveAccount(account, target);
  }
  // Lots written before accounts owned them hang off the portfolio; the legacy `portfolio` field may name it too.
  const lots = yield* Database.query(Filter.type(Finance.Lot)).run;
  let moved = 0;
  for (const lot of lots) {
    const parented = Obj.getParent(lot)?.id === source.id;
    const named = lot.portfolio !== undefined && targetId(lot.portfolio) === source.id;
    if (parented) {
      Obj.setParent(lot, target);
    }
    if (named) {
      Obj.update(lot, (lot) => {
        lot.portfolio = Ref.make(target);
      });
    }
    if (parented || named) {
      moved++;
    }
  }
  const connector = source.connector;
  if (connector) {
    // Reparented whether or not the target takes it over, so the source's deletion does not cascade to its reports.
    const feed = source.feed ? yield* Effect.orDie(Database.load(source.feed)) : undefined;
    if (feed) {
      Obj.setParent(feed, target);
    }
    Obj.update(source, (source) => {
      source.feed = undefined;
    });
    if (!target.connector) {
      Obj.update(target, (target) => {
        target.connector = connector;
        if (feed) {
          target.feed = Ref.make(feed);
        }
      });
    }
  }
  yield* removeListed(source);
  yield* Database.flush();
  return { merged: true, accounts: accounts.length, lots: moved, ...(connector ? { connector } : {}) };
});

/**
 * Folds a duplicate instrument into the one kept: lots and transactions that name the duplicate name the kept one,
 * its foreign keys and any field the kept one lacks carry over, and the duplicate is deleted with its cached closes,
 * which a price refresh fetches again.
 */
export const mergeInstruments = Effect.fn('Ledger.mergeInstruments')(function* (
  keep: Finance.Instrument,
  duplicate: Finance.Instrument,
) {
  if (keep.id === duplicate.id) {
    return { merged: false, lots: 0, transactions: 0 };
  }
  // A legacy portfolio feed can hold transactions that name the duplicate; migrated, they are retargeted below.
  yield* migrateAll();
  const lots = (yield* Database.query(Filter.type(Finance.Lot)).run).filter(
    (lot) => targetId(lot.instrument) === duplicate.id,
  );
  for (const lot of lots) {
    Obj.update(lot, (lot) => {
      lot.instrument = Ref.make(keep);
    });
  }
  const accounts = yield* Database.query(Filter.type(Finance.Account)).run;
  let transactions = 0;
  for (const account of accounts) {
    const rows = (yield* items(account, Finance.Transaction)).filter(
      (row) => row.instrument !== undefined && targetId(row.instrument) === duplicate.id,
    );
    for (const row of rows) {
      Obj.update(row, (row) => {
        row.instrument = Ref.make(keep);
      });
    }
    transactions += rows.length;
  }
  const known = new Set(keysOf(keep));
  const learned = foreignKeysOf(duplicate).filter((key) => !known.has(keyId(key)));
  Obj.update(keep, (keep) => {
    Obj.getMeta(keep).keys.push(...learned);
    keep.exchange ??= duplicate.exchange;
    keep.currency ??= duplicate.currency;
    keep.assetClass ??= duplicate.assetClass;
    keep.sector ??= duplicate.sector;
    keep.industry ??= duplicate.industry;
    keep.country ??= duplicate.country;
    keep.description ??= duplicate.description;
  });
  yield* removeListed(duplicate);
  yield* Database.flush();
  return { merged: true, lots: lots.length, transactions };
});

//
// Migration from portfolio feeds
//

/** Foreign-key source given to a migrated row that had no key, so a rerun of the migration finds it. */
export const MIGRATED_SOURCE = 'org.dxos.plugin.finance.migrated';

const migratedKeys = (row: Obj.Unknown): Finance.ForeignKey[] => {
  const keys = foreignKeysOf(row);
  return keys.length > 0 ? keys : [{ source: MIGRATED_SOURCE, id: row.id }];
};

const copyTransaction = (row: Finance.Transaction, account: Finance.Account): Finance.Transaction =>
  Obj.make(Finance.Transaction, {
    [Obj.Meta]: { keys: migratedKeys(row) },
    kind: row.kind,
    date: row.date,
    amount: row.amount,
    currency: row.currency,
    account: Ref.make(account),
    instrument: row.instrument,
    symbol: row.symbol,
    quantity: row.quantity,
    price: row.price,
    commission: row.commission,
    counterparty: row.counterparty,
    description: row.description,
    fxRate: row.fxRate,
  });

const copyValuation = (row: Finance.Valuation, account: Finance.Account): Finance.Valuation =>
  Obj.make(Finance.Valuation, {
    [Obj.Meta]: { keys: migratedKeys(row) },
    account: Ref.make(account),
    date: row.date,
    currency: row.currency,
    total: row.total,
    cash: row.cash,
    holdings: row.holdings,
    source: row.source,
  });

/** The rows a portfolio's legacy feed still holds; none once it is migrated, except orphans. */
const legacyRows = Effect.fn('Ledger.legacyRows')(function* (portfolio: Finance.Portfolio) {
  const feed = portfolio.feed
    ? yield* Database.load(portfolio.feed).pipe(Effect.catchTag('EntityNotFoundError', () => Effect.succeed(undefined)))
    : undefined;
  return {
    feed,
    transactions: feed ? yield* items(feed, Finance.Transaction) : [],
    valuations: feed ? yield* items(feed, Finance.Valuation) : [],
  };
});

/** What {@link migratePortfolio} did. */
export type Migration = {
  /** Rows moved out of the portfolio's legacy feed into account feeds. */
  readonly transactions: number;
  readonly valuations: number;
  /** Lots reparented from the portfolio to their account. */
  readonly lots: number;
  /** Rows left in the legacy feed because their account no longer exists. */
  readonly orphaned: number;
};

/**
 * Moves a portfolio's history to where the model keeps it: each transaction and valuation in the portfolio's legacy
 * feed into the feed of its account, and each lot under its account. A row is appended to the account feed (skipped
 * when its key is already there) and only then removed from the legacy feed, so an interrupted run loses nothing and
 * a rerun finishes it. Rows that name no account go to the portfolio's {@link unassignedAccount}; rows whose account
 * no longer exists stay behind as orphans. A migrated portfolio costs one query of its legacy feed.
 */
export const migratePortfolio = Effect.fn('Ledger.migratePortfolio')(function* (portfolio: Finance.Portfolio) {
  const { feed, transactions, valuations } = yield* legacyRows(portfolio);
  const strays = yield* Database.query(
    Query.select(Filter.and(Filter.type(Finance.Lot), Filter.childOf(portfolio, { transitive: false }))),
  ).run;
  if (transactions.length === 0 && valuations.length === 0 && strays.length === 0) {
    return { transactions: 0, valuations: 0, lots: 0, orphaned: 0 } satisfies Migration;
  }

  const live = new Map(
    (yield* Database.query(Filter.type(Finance.Account)).run).map((account) => [account.id, account]),
  );
  let unassigned: Finance.Account | undefined;
  /** The account a ref names; the unassigned account for no ref; undefined when the account is gone. */
  const home = Effect.fn(function* (ref: { readonly uri: string } | undefined) {
    if (ref) {
      return live.get(targetId(ref));
    }
    unassigned ??= yield* unassignedAccount(portfolio);
    return unassigned;
  });

  const groups = new Map<
    string,
    { account: Finance.Account; transactions: Finance.Transaction[]; valuations: Finance.Valuation[] }
  >();
  const groupOf = (account: Finance.Account) => {
    const group = groups.get(account.id) ?? { account, transactions: [], valuations: [] };
    groups.set(account.id, group);
    return group;
  };
  let orphaned = 0;
  for (const row of transactions) {
    const account = yield* home(row.account);
    account ? groupOf(account).transactions.push(row) : orphaned++;
  }
  for (const row of valuations) {
    const account = yield* home(row.account);
    account ? groupOf(account).valuations.push(row) : orphaned++;
  }

  const moved = { transactions: 0, valuations: 0 };
  for (const group of groups.values()) {
    yield* appendTransactions(
      group.account,
      group.transactions.map((row) => copyTransaction(row, group.account)),
    );
    yield* appendValuations(
      group.account,
      group.valuations.map((row) => copyValuation(row, group.account)),
    );
    if (feed) {
      // Only after the copies are in the account feed, so a row is never in neither.
      yield* Feed.remove(feed, [...group.transactions, ...group.valuations]);
    }
    moved.transactions += group.transactions.length;
    moved.valuations += group.valuations.length;
  }

  for (const lot of strays) {
    const account = (yield* home(lot.account)) ?? (yield* home(undefined));
    if (account) {
      Obj.setParent(lot, account);
      if (lot.account === undefined || targetId(lot.account) !== account.id) {
        Obj.update(lot, (lot) => {
          lot.account = Ref.make(account);
        });
      }
    }
  }
  yield* Database.flush();
  return { ...moved, lots: strays.length, orphaned } satisfies Migration;
});

/** {@link migratePortfolio} for every portfolio in the space. */
export const migrateAll = Effect.fn('Ledger.migrateAll')(function* () {
  const portfolios = yield* Database.query(Filter.type(Finance.Portfolio)).run;
  return yield* Effect.forEach(portfolios, migratePortfolio);
});

/**
 * A portfolio's history: its accounts and, from their feeds in one query each, their transactions and valuations.
 * `orphaned` are the rows its legacy feed still holds because their account no longer exists; they count nowhere.
 */
export const historyOf = Effect.fn('Ledger.historyOf')(function* (portfolio: Finance.Portfolio) {
  yield* migratePortfolio(portfolio);
  const legacy = yield* legacyRows(portfolio);
  return {
    accounts: yield* accountsOf(portfolio),
    transactions: yield* items(portfolio, Finance.Transaction),
    valuations: yield* items(portfolio, Finance.Valuation),
    orphaned: { feed: legacy.feed, transactions: legacy.transactions, valuations: legacy.valuations },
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

/** The lots of an account, or of every account of a portfolio. */
export const lotsOf = (
  owner: Finance.Account | Finance.Portfolio,
): Effect.Effect<Finance.Lot[], never, Database.Service> =>
  Database.query(Query.select(Filter.and(Filter.type(Finance.Lot), Filter.childOf(owner)))).run.pipe(
    Effect.map((found) => [...found]),
  );
