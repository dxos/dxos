//
// Copyright 2026 DXOS.org
//

import * as Analytics from '../analytics/Analytics.ts';
import * as PriceCache from '../prices/PriceCache.ts';

/** An account as the dashboard shows it. */
export type AccountInfo = {
  readonly id: string;
  readonly name: string;
  readonly institution: string;
  readonly kind?: string;
  readonly number?: string;
  readonly currency?: string;
};

/** A lot as the dashboard reads it; amounts in its own currency. */
export type LotInfo = {
  readonly instrument: string;
  readonly symbol: string;
  readonly name?: string;
  readonly assetClass?: string;
  readonly account?: string;
  readonly quantity: number;
  readonly value?: number;
  readonly markPrice?: number;
  readonly costBasis?: number;
  readonly unrealizedPnl?: number;
  readonly realizedPnl?: number;
  readonly acquired?: string;
  readonly sold?: string;
  readonly currency?: string;
  readonly fxRate?: number;
};

/** A transaction as the dashboard reads it; amounts in its own currency. */
export type TransactionInfo = {
  readonly id: string;
  readonly date: string;
  readonly kind: string;
  readonly amount: number;
  readonly currency: string;
  readonly fxRate?: number;
  readonly account?: string;
  /** Id of the instrument the transaction names, when linked. */
  readonly instrument?: string;
  readonly symbol?: string;
  readonly quantity?: number;
  readonly price?: number;
  readonly commission?: number;
  readonly description?: string;
  readonly counterparty?: string;
};

/** A valuation as the dashboard reads it; amounts in its own currency. */
export type ValuationInfo = {
  readonly date: string;
  readonly account?: string;
  readonly total: number;
  readonly cash?: number;
  readonly currency: string;
  /** `computed` ranks below the ledger; absent reads as `reported`. */
  readonly source?: 'reported' | 'computed';
};

/** Whether a valuation is a reported balance, which outranks any computed value of its account and day. */
export const isReported = (valuation: Pick<ValuationInfo, 'source'>): boolean => valuation.source !== 'computed';

/**
 * Points from several sources, highest priority first: a point is dropped when an earlier source already values its
 * account on its day.
 */
export const byPriority = (...sources: readonly (readonly Analytics.NavPoint[])[]): Analytics.NavPoint[] => {
  const taken = new Set<string>();
  const points: Analytics.NavPoint[] = [];
  for (const source of sources) {
    const keys = source.map((point) => `${point.account}|${Analytics.day(point.date)}`);
    source.forEach((point, index) => {
      if (!taken.has(keys[index])) {
        points.push(point);
      }
    });
    keys.forEach((key) => taken.add(key));
  }
  return points;
};

/** Cached daily closes, by instrument id, and FX series the dashboard values holdings with. */
export type PriceInput = PriceCache.PriceBook;

/** Everything the dashboard computes from. */
export type DashboardInput = {
  readonly baseCurrency: string;
  readonly accounts: readonly AccountInfo[];
  readonly lots: readonly LotInfo[];
  readonly transactions: readonly TransactionInfo[];
  readonly valuations: readonly ValuationInfo[];
  /** Today, ISO date; the NAV walk runs to it. */
  readonly today: string;
  /** Cached closes; with them, days without a reported valuation are valued from the ledger at each day's close. */
  readonly prices?: PriceInput;
};

export const COMPOSITION_GROUPS = ['assetClass', 'account', 'currency', 'holding'] as const;
export type CompositionGroup = (typeof COMPOSITION_GROUPS)[number];

export const LEDGER_TABS = ['all', 'trades', 'cash', 'income', 'costs', 'spending'] as const;
export type LedgerTab = (typeof LEDGER_TABS)[number];

/** What the viewer chose: filters, chart mode and range, composition grouping, ledger tab. */
export type DashboardView = {
  /** Selected account ids; undefined selects every account except bank and card accounts. */
  readonly accounts?: ReadonlySet<string>;
  /** Selected asset classes; undefined selects all. */
  readonly classes?: ReadonlySet<string>;
  readonly mode: Analytics.ChartMode;
  readonly range: Analytics.Range;
  readonly composition: CompositionGroup;
  readonly ledger: LedgerTab;
};

export const DEFAULT_VIEW: DashboardView = { mode: 'value', range: '1y', composition: 'assetClass', ledger: 'all' };

/** Accounts outside the investment view unless selected: everyday banking. */
const BANK_KINDS: ReadonlySet<string> = new Set(['checking', 'savings', 'credit-card']);

/** Unknown asset classes and uninvested money group under these. */
const UNCLASSIFIED = 'other';

/** A lot holds shares but nothing values them: no reported value and no price to mark them at. */
export const isUnpriced = (lot: LotInfo): boolean => lot.quantity > 0 && !lot.value && !lot.markPrice;

export type HoldingRow = {
  readonly id: string;
  readonly instrument: string;
  readonly symbol: string;
  readonly name: string;
  readonly assetClass: string;
  readonly accounts: string;
  readonly quantity: number;
  /** Undefined when the holding is unpriced. */
  readonly lastPrice?: number;
  readonly currency: string;
  readonly value: number;
  readonly cost?: number;
  readonly unrealizedPnl?: number;
  readonly weight: number;
  readonly lots: number;
  /** No price is known: its value of 0 means "not valued", not "worth nothing". */
  readonly unpriced: boolean;
};

export type LedgerRow = {
  readonly id: string;
  readonly date: string;
  readonly account: string;
  readonly kind: string;
  readonly instrument: string;
  readonly quantity?: number;
  readonly price?: number;
  readonly amount: number;
  readonly currency: string;
  readonly baseAmount: number;
  readonly note: string;
};

/** A labelled figure; `undefined` shows as a dash rather than a wrong number. */
export type Figure = { readonly id: string; readonly value?: number; readonly percent?: boolean };

export type DashboardModel = {
  readonly baseCurrency: string;
  readonly accountOptions: readonly (AccountInfo & { readonly weight: number; readonly selected: boolean })[];
  readonly classOptions: readonly { readonly id: string; readonly weight: number; readonly selected: boolean }[];
  /** Whether any filter narrows the view. */
  readonly filtered: boolean;
  readonly hero: {
    readonly value: number;
    readonly equity: number;
    readonly cash: number;
    readonly pnl?: number;
    readonly pnlPercent?: number;
    readonly twrAnnualized?: number;
    readonly mwr?: number;
    /** Holdings with no price, left out of the value. */
    readonly unpriced: number;
  };
  readonly chart: { readonly rows: readonly Analytics.ChartRow[]; readonly start?: string; readonly end?: string };
  readonly composition: readonly Analytics.Slice[];
  readonly holdings: readonly HoldingRow[];
  readonly returns: readonly Figure[];
  readonly cashAndPnl: readonly Figure[];
  readonly quarters: readonly Analytics.Quarter[];
  readonly fees: readonly { readonly group: string; readonly value: number }[];
  readonly ledger: readonly LedgerRow[];
  /** Transactions per day in the selected accounts, for the activity matrix. */
  readonly activity: readonly { readonly date: string; readonly value: number }[];
  /** The latest rate to base per currency, for display-currency conversion. */
  readonly rates: Readonly<Record<string, number>>;
};

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** A position as a walk over the ledger leaves it: net shares at average cost, marked at the last trade price. */
type Position = {
  quantity: number;
  cost: number;
  markPrice: number;
  last: TransactionInfo;
};

/**
 * Whether a transaction changes a position's share count: a trade, or a zero-cash row (a split, a merger's share leg,
 * an in-kind deposit, withdrawal or fee such as a crypto transfer) whose signed quantity is the shares it adds or
 * removes.
 */
const movesShares = (transaction: TransactionInfo): boolean =>
  Boolean(transaction.symbol || transaction.instrument) &&
  Boolean(transaction.quantity) &&
  (transaction.kind === 'buy' || transaction.kind === 'sell' || transaction.amount === 0);

const positionKey = (transaction: TransactionInfo) =>
  `${transaction.account ?? ''}|${transaction.instrument ?? transaction.symbol}`;

/** Applies one share-moving transaction to its position. */
const applyToPosition = (position: Position | undefined, transaction: TransactionInfo): Position => {
  const state = position ?? { quantity: 0, cost: 0, markPrice: 0, last: transaction };
  const signed = transaction.quantity ?? 0;
  const shares = Math.abs(signed);
  if (transaction.kind !== 'buy' && transaction.kind !== 'sell' && transaction.kind !== 'other') {
    // An in-kind movement is no trade: shares arriving bring the cost basis the row states (its `price` per share),
    // and shares leaving take their share of the cost with them.
    const quantity = Math.max(0, state.quantity + signed);
    if (signed > 0) {
      const price = transaction.price;
      return {
        quantity,
        cost: state.cost + (price === undefined ? 0 : shares * price),
        markPrice: state.quantity > 1e-9 || price === undefined ? state.markPrice : price,
        last: transaction,
      };
    }
    const kept = state.quantity > 1e-9 ? quantity / state.quantity : 0;
    return { ...state, quantity, cost: quantity <= 1e-9 ? 0 : state.cost * kept, last: transaction };
  }
  if (transaction.kind === 'other') {
    // A split keeps the position's value and cost, so the mark price scales with the share count.
    const quantity = Math.max(0, state.quantity + signed);
    return {
      quantity,
      cost: quantity <= 1e-9 ? 0 : state.cost,
      markPrice: quantity > 0 && state.quantity > 0 ? (state.markPrice * state.quantity) / quantity : state.markPrice,
      last: transaction,
    };
  }
  const price = transaction.price ?? Math.abs(transaction.amount) / shares;
  if (transaction.kind === 'buy') {
    return {
      quantity: state.quantity + shares,
      cost: state.cost + shares * price,
      markPrice: price,
      last: transaction,
    };
  }
  if (state.quantity <= 0) {
    return { ...state, markPrice: price, last: transaction };
  }
  // Average cost: a sale removes its share of the cost basis.
  const sold = Math.min(shares, state.quantity);
  return {
    quantity: Math.max(0, state.quantity - shares),
    cost: state.cost - (state.cost / state.quantity) * sold,
    markPrice: price,
    last: transaction,
  };
};

const byDate = (transactions: readonly TransactionInfo[]) =>
  [...transactions].sort((left, right) => left.date.localeCompare(right.date));

const toLot = (position: Position): LotInfo[] => {
  if (position.quantity <= 1e-9) {
    return [];
  }
  const { last, quantity, markPrice, cost } = position;
  const value = quantity * markPrice;
  return [
    {
      instrument: last.instrument ?? last.symbol ?? '',
      symbol: last.symbol ?? '',
      account: last.account,
      quantity,
      markPrice,
      value,
      costBasis: cost,
      unrealizedPnl: value - cost,
      currency: last.currency,
      fxRate: last.fxRate,
    },
  ];
};

/**
 * Open positions implied by the trades, for a portfolio filled from documents that has no lots: per account and
 * instrument, the net quantity at average cost, marked at the last trade price.
 */
export const lotsFromTransactions = (transactions: readonly TransactionInfo[]): LotInfo[] => {
  const positions = new Map<string, Position>();
  for (const transaction of byDate(transactions)) {
    if (movesShares(transaction)) {
      positions.set(positionKey(transaction), applyToPosition(positions.get(positionKey(transaction)), transaction));
    }
  }
  return [...positions.values()].flatMap(toLot);
};

/**
 * Each account's value at the end of every day it has a transaction: the cash its ledger leaves plus its positions
 * marked at their last trade price. It stands in for valuations, which a portfolio filled from documents lacks.
 */
export const navFromTransactions = (
  transactions: readonly TransactionInfo[],
  toBase: (amount: number, currency: string | undefined, fxRate?: number) => number,
): Analytics.NavPoint[] => {
  const cash = new Map<string, number>();
  const positions = new Map<string, Position>();
  const points: Analytics.NavPoint[] = [];
  const sorted = byDate(transactions);
  sorted.forEach((transaction, index) => {
    const account = transaction.account ?? '';
    cash.set(account, (cash.get(account) ?? 0) + toBase(transaction.amount, transaction.currency, transaction.fxRate));
    if (movesShares(transaction)) {
      positions.set(positionKey(transaction), applyToPosition(positions.get(positionKey(transaction)), transaction));
    }
    const date = Analytics.day(transaction.date);
    if (index < sorted.length - 1 && Analytics.day(sorted[index + 1].date) === date) {
      return;
    }
    const holdings = new Map<string, number>();
    for (const position of positions.values()) {
      const { last } = position;
      const id = last.account ?? '';
      holdings.set(
        id,
        (holdings.get(id) ?? 0) + toBase(position.quantity * position.markPrice, last.currency, last.fxRate),
      );
    }
    for (const id of new Set([...cash.keys(), ...holdings.keys()])) {
      const balance = cash.get(id) ?? 0;
      points.push({ date, account: id, total: balance + (holdings.get(id) ?? 0), cash: balance });
    }
  });
  return points;
};

/**
 * Computed points moved onto broker truth: from the day of an account's reported valuation on, a computed point is
 * that report's value plus what the ledger says changed since that day. A ledger that misses something the report
 * knows of — shares transferred in from another broker, a balance from before the first statement — then no longer
 * drops the account's value the day after a report. Days before an account's first report are left as computed.
 */
export const rebaseOnReports = (
  computed: readonly Analytics.NavPoint[],
  reported: readonly Analytics.NavPoint[],
): Analytics.NavPoint[] => {
  const reports = new Map<string, Analytics.NavPoint[]>();
  for (const point of reported) {
    reports.set(point.account, [...(reports.get(point.account) ?? []), point]);
  }
  if (reports.size === 0) {
    return [...computed];
  }
  for (const points of reports.values()) {
    points.sort((left, right) => left.date.localeCompare(right.date));
  }
  const series = new Map<string, Analytics.NavPoint[]>();
  for (const point of computed) {
    series.set(point.account, [...(series.get(point.account) ?? []), point]);
  }
  /** The last of `points`, sorted by day, on or before `date`. */
  const latestOn = (points: readonly Analytics.NavPoint[], date: string): Analytics.NavPoint | undefined => {
    let found: Analytics.NavPoint | undefined;
    for (const point of points) {
      if (Analytics.day(point.date) > date) {
        break;
      }
      found = point;
    }
    return found;
  };
  return [...series.entries()].flatMap(([account, points]) => {
    const anchors = reports.get(account);
    if (!anchors) {
      return points;
    }
    const sorted = [...points].sort((left, right) => left.date.localeCompare(right.date));
    return sorted.map((point) => {
      const anchor = latestOn(anchors, Analytics.day(point.date));
      if (!anchor) {
        return point;
      }
      const then = latestOn(sorted, Analytics.day(anchor.date));
      return {
        ...point,
        total: anchor.total + point.total - (then?.total ?? 0),
        cash:
          anchor.cash === undefined || point.cash === undefined
            ? point.cash
            : anchor.cash + point.cash - (then?.cash ?? 0),
      };
    });
  });
};

/** Each account's value on `today` from what it holds: its open lots plus the cash its ledger leaves. */
export const valueFromLots = (
  lots: readonly LotInfo[],
  transactions: readonly TransactionInfo[],
  today: string,
  toBase: (amount: number, currency: string | undefined, fxRate?: number) => number,
): Analytics.NavPoint[] => {
  const cash = new Map<string, number>();
  for (const transaction of transactions) {
    const account = transaction.account ?? '';
    cash.set(account, (cash.get(account) ?? 0) + toBase(transaction.amount, transaction.currency, transaction.fxRate));
  }
  const holdings = new Map<string, number>();
  for (const lot of lots) {
    if (!lot.sold) {
      const account = lot.account ?? '';
      const value = toBase(lot.value ?? (lot.markPrice ?? 0) * lot.quantity, lot.currency, lot.fxRate);
      holdings.set(account, (holdings.get(account) ?? 0) + value);
    }
  }
  return [...new Set([...cash.keys(), ...holdings.keys()])].map((account) => {
    const balance = cash.get(account) ?? 0;
    return { date: today, account, total: (holdings.get(account) ?? 0) + balance, cash: balance };
  });
};

/** Securities leaving an account without cash: a zero-cash withdrawal with a negative quantity. */
const isDeparture = (transaction: TransactionInfo): boolean =>
  transaction.kind === 'withdrawal' &&
  transaction.amount === 0 &&
  (transaction.quantity ?? 0) < 0 &&
  Boolean(transaction.symbol);

/** Days either side of a departure in which a recorded arrival of the same symbol counts as its other half. */
const ARRIVAL_WINDOW_DAYS = 30;

/**
 * The ledger with the arriving half of each in-kind transfer that only the sender recorded. A broker that received
 * the shares often reports them as holdings and never as a transfer, so its ledger alone would leave them out of
 * every day before its first report. The arrival is inferred only when exactly one other account holds stored lots
 * of the symbol and no arrival of it is recorded near the day; it carries no cost, which the sender's row does not
 * state.
 */
export const inferArrivals = (
  transactions: readonly TransactionInfo[],
  stored: readonly LotInfo[],
): TransactionInfo[] => {
  const symbolOf = (value: string | undefined) => value?.toUpperCase() ?? '';
  const inferred = transactions.filter(isDeparture).flatMap((departure): TransactionInfo[] => {
    const symbol = symbolOf(departure.symbol);
    const recorded = transactions.some(
      (other) =>
        other.kind === 'deposit' &&
        other.amount === 0 &&
        (other.quantity ?? 0) > 0 &&
        other.account !== departure.account &&
        symbolOf(other.symbol) === symbol &&
        Math.abs(Analytics.daysBetween(Analytics.day(departure.date), Analytics.day(other.date))) <=
          ARRIVAL_WINDOW_DAYS,
    );
    const holders = stored.filter(
      (lot) => !lot.sold && lot.account !== departure.account && symbolOf(lot.symbol) === symbol,
    );
    const accounts = new Set(holders.map((lot) => lot.account));
    const [holder] = holders;
    if (recorded || accounts.size !== 1 || holder?.account === undefined) {
      return [];
    }
    return [
      {
        id: `${departure.id}:arrival`,
        date: departure.date,
        kind: 'deposit',
        amount: 0,
        currency: holder.currency ?? departure.currency,
        account: holder.account,
        instrument: holder.instrument,
        symbol: holder.symbol,
        quantity: -(departure.quantity ?? 0),
      },
    ];
  });
  return inferred.length === 0 ? [...transactions] : [...transactions, ...inferred];
};

/** What {@link navPointsOf} values a portfolio from. */
export type NavInput = {
  /** Reported and stored computed valuations, in base currency. */
  readonly reported: readonly Analytics.NavPoint[];
  readonly storedComputed: readonly Analytics.NavPoint[];
  readonly transactions: readonly TransactionInfo[];
  /** The lots shown ({@link positionsOf}): stored ones, and those derived from the trades of the other accounts. */
  readonly lots: readonly LotInfo[];
  /** Accounts whose lots are stored ({@link storedAccountsOf}); the rest are valued from their ledger. */
  readonly storedAccounts: ReadonlySet<string>;
  readonly prices?: PriceInput;
  readonly base: string;
  readonly today: string;
  readonly rates?: Readonly<Record<string, number>>;
  readonly toBase: (amount: number, currency: string | undefined, fxRate?: number) => number;
};

/**
 * Every account's value by day, the one rule the dashboard and `GetPortfolioSummary` share. In order of trust: a
 * reported valuation; for an account no statement values, today's stored lots plus its replayed cash; the ledger at
 * cached closes, moved onto the account's latest report ({@link rebaseOnReports}); a stored computed valuation.
 * Without cached prices: valuations where there are any, else the history the trades imply, ending with today's
 * holdings.
 */
export const navPointsOf = (input: NavInput): Analytics.NavPoint[] => {
  const { reported, storedComputed, lots, prices, base, today, toBase } = input;
  const transactions = inferArrivals(
    input.transactions,
    lots.filter((lot) => input.storedAccounts.has(lot.account ?? '')),
  );
  const fromLots = valueFromLots(lots, transactions, today, toBase);
  if (prices) {
    const reportedAccounts = new Set(reported.map((point) => point.account));
    const lotAccounts = new Set(lots.filter((lot) => !lot.sold).map((lot) => lot.account ?? ''));
    const points = byPriority(
      reported,
      fromLots.filter(
        (point) =>
          input.storedAccounts.has(point.account) &&
          lotAccounts.has(point.account) &&
          !reportedAccounts.has(point.account),
      ),
      rebaseOnReports(navFromPrices(transactions, prices, base, today, input.rates), reported),
      storedComputed,
    );
    const valued = new Set(points.map((point) => point.account));
    return [...points, ...fromLots.filter((point) => !valued.has(point.account))];
  }
  if (reported.length + storedComputed.length > 0) {
    return byPriority(reported, storedComputed);
  }
  return [...navFromTransactions(transactions, toBase), ...fromLots];
};

/** Converts an amount to base on a day: at the cached rate of that day, else at the latest rate a row carries. */
type DayConverter = (amount: number, currency: string | undefined, date: string) => number;

const dayConverter =
  (base: string, prices: PriceInput, rates: Readonly<Record<string, number>>): DayConverter =>
  (amount, currency, date) => {
    if (!currency) {
      return amount;
    }
    const rate = PriceCache.rateOn(prices.fx, currency, base, date);
    return rate !== undefined ? amount * rate : Analytics.toBase(amount, currency, base, rates);
  };

/** A position's price on a day: its cached close, in the currency it is quoted in, else its last trade price. */
const markOn = (
  position: Position,
  prices: PriceInput,
  date: string,
): { readonly price: number; readonly currency?: string; readonly priced: boolean } => {
  const { last } = position;
  const instrument = last.instrument ?? last.symbol;
  const close = instrument ? PriceCache.closeOn(prices.closes.get(instrument) ?? [], date) : undefined;
  return close !== undefined && instrument
    ? { price: close, currency: prices.currencies.get(instrument) ?? last.currency, priced: true }
    : { price: position.markPrice, currency: last.currency, priced: false };
};

/**
 * Each account's value on every day from its first transaction to `today`, recomputed from the ledger: the cash it
 * leaves in each currency plus the shares it holds, both at that day's close and FX rate from the price cache. A
 * position with no cached close is marked at its last trade price.
 */
export const navFromPrices = (
  transactions: readonly TransactionInfo[],
  prices: PriceInput,
  base: string,
  today: string,
  rates: Readonly<Record<string, number>> = {},
): Analytics.NavPoint[] => {
  const sorted = byDate(transactions);
  if (sorted.length === 0) {
    return [];
  }
  const toBase = dayConverter(base, prices, rates);
  const cash = new Map<string, Map<string, number>>();
  const positions = new Map<string, Position>();
  const points: Analytics.NavPoint[] = [];
  let next = 0;
  for (const date of Analytics.dateRange(Analytics.day(sorted[0].date), today)) {
    for (; next < sorted.length && Analytics.day(sorted[next].date) <= date; next++) {
      const transaction = sorted[next];
      const balances = cash.get(transaction.account ?? '') ?? new Map<string, number>();
      balances.set(transaction.currency, (balances.get(transaction.currency) ?? 0) + transaction.amount);
      cash.set(transaction.account ?? '', balances);
      if (movesShares(transaction)) {
        positions.set(positionKey(transaction), applyToPosition(positions.get(positionKey(transaction)), transaction));
      }
    }
    const holdings = new Map<string, number>();
    for (const position of positions.values()) {
      if (position.quantity <= 1e-9) {
        continue;
      }
      const mark = markOn(position, prices, date);
      const account = position.last.account ?? '';
      holdings.set(account, (holdings.get(account) ?? 0) + toBase(position.quantity * mark.price, mark.currency, date));
    }
    for (const account of new Set([...cash.keys(), ...holdings.keys()])) {
      const balance = [...(cash.get(account) ?? [])].reduce(
        (total, [currency, amount]) => total + toBase(amount, currency, date),
        0,
      );
      points.push({ date, account, total: balance + (holdings.get(account) ?? 0), cash: balance });
    }
  }
  return points;
};

/**
 * Re-marks positions derived from the ledger at their latest cached close, in the currency the listing is quoted in;
 * the cost moves into that currency when it differs from the one the shares were bought in.
 */
export const markLots = (lots: readonly LotInfo[], prices: PriceInput, base: string, today: string): LotInfo[] =>
  lots.map((lot) => {
    const close = PriceCache.closeOn(prices.closes.get(lot.instrument) ?? [], today);
    if (close === undefined) {
      return lot;
    }
    const currency = prices.currencies.get(lot.instrument) ?? lot.currency;
    const value = lot.quantity * close;
    const rate = (code: string | undefined) =>
      code === undefined ? undefined : PriceCache.rateOn(prices.fx, code, base, today);
    const costRate =
      lot.currency === currency ? 1 : (rate(lot.currency) ?? Number.NaN) / (rate(currency) ?? Number.NaN);
    const costBasis = lot.costBasis !== undefined && Number.isFinite(costRate) ? lot.costBasis * costRate : undefined;
    return {
      ...lot,
      markPrice: close,
      value,
      currency,
      fxRate: rate(currency),
      costBasis,
      unrealizedPnl: costBasis === undefined ? undefined : value - costBasis,
    };
  });

/** Accounts whose positions are stored lots; a lot naming no account speaks for every account. */
export const storedAccountsOf = (stored: readonly LotInfo[]): ReadonlySet<string> =>
  new Set(stored.map((lot) => lot.account ?? ''));

/**
 * The positions a portfolio shows: each account's stored lots, and for an account with none, the positions its trades
 * imply, at their latest cached close when there is one. Stored lots that name no account cannot be told apart by
 * account, so they stand for the whole portfolio.
 */
export const positionsOf = (
  stored: readonly LotInfo[],
  transactions: readonly TransactionInfo[],
  prices: PriceInput | undefined,
  base: string,
  today: string,
): LotInfo[] => {
  // A stored lot that carries no value of its own (a chain balance) is valued at the cached close, as a derived one is.
  const shown = prices
    ? stored.map((lot) =>
        lot.value === undefined && lot.markPrice === undefined ? markLots([lot], prices, base, today)[0] : lot,
      )
    : [...stored];
  if (stored.some((lot) => lot.account === undefined)) {
    return shown;
  }
  const storedAccounts = storedAccountsOf(stored);
  const derived = lotsFromTransactions(
    transactions.filter((transaction) => !storedAccounts.has(transaction.account ?? '')),
  );
  return [...shown, ...(prices ? markLots(derived, prices, base, today) : derived)];
};

/** Computes every panel of the dashboard from its input and the viewer's choices. */
export const buildDashboard = (dashboardInput: DashboardInput, view: DashboardView): DashboardModel => {
  const prices = dashboardInput.prices && dashboardInput.prices.closes.size > 0 ? dashboardInput.prices : undefined;
  const base = dashboardInput.baseCurrency;
  const input = {
    ...dashboardInput,
    lots: positionsOf(dashboardInput.lots, dashboardInput.transactions, prices, base, dashboardInput.today),
  };
  // Today's cached FX rates win over the latest rate a row happens to carry.
  const cachedRates = prices
    ? Object.fromEntries(
        [
          ...new Set([
            ...input.lots.flatMap((lot) => (lot.currency ? [lot.currency] : [])),
            ...input.transactions.map((transaction) => transaction.currency),
            ...input.accounts.flatMap((account) => (account.currency ? [account.currency] : [])),
          ]),
        ].flatMap((currency) => {
          const rate = PriceCache.rateOn(prices.fx, currency, base, input.today);
          return rate === undefined ? [] : [[currency.toUpperCase(), rate]];
        }),
      )
    : {};
  const rates = {
    ...Analytics.latestRates([...input.lots.map((lot) => ({ ...lot, date: input.today })), ...input.transactions]),
    ...cachedRates,
  };
  const toBase = (amount: number, currency: string | undefined, fxRate?: number) =>
    Analytics.toBase(amount, currency ?? base, base, rates, fxRate);
  const accountsById = new Map(input.accounts.map((account) => [account.id, account]));
  const accountName = (id: string | undefined) => (id ? (accountsById.get(id)?.name ?? id) : '—');

  // Account selection.
  const defaultAccounts = new Set(
    input.accounts.filter((account) => !BANK_KINDS.has(account.kind ?? '')).map((account) => account.id),
  );
  const selectedAccounts = view.accounts ?? defaultAccounts;
  const inAccounts = (account: string | undefined) => account === undefined || selectedAccounts.has(account);

  // Open positions in base currency.
  const open = input.lots.filter((lot) => !lot.sold);
  const lotValue = (lot: LotInfo) => toBase(lot.value ?? (lot.markPrice ?? 0) * lot.quantity, lot.currency, lot.fxRate);
  const classOf = (lot: LotInfo) => lot.assetClass ?? UNCLASSIFIED;

  const accountValues = Analytics.composition(open, (lot) => lot.account ?? '', lotValue);
  const accountTotal = sum(accountValues.map((slice) => slice.value));
  const accountOptions = input.accounts.map((account) => ({
    ...account,
    weight:
      accountTotal === 0 ? 0 : (accountValues.find((slice) => slice.group === account.id)?.value ?? 0) / accountTotal,
    selected: selectedAccounts.has(account.id),
  }));

  const accountLots = open.filter((lot) => inAccounts(lot.account));
  const classValues = Analytics.composition(accountLots, classOf, lotValue);
  const classTotal = sum(classValues.map((slice) => slice.value));
  const classOptions = classValues.map((slice) => ({
    id: slice.group,
    weight: classTotal === 0 ? 0 : slice.value / classTotal,
    selected: !view.classes || view.classes.has(slice.group),
  }));
  const inClasses = (lot: LotInfo) => !view.classes || view.classes.has(classOf(lot));
  const visibleLots = accountLots.filter(inClasses);

  // Ledger in base currency.
  const entries = input.transactions
    .filter((transaction) => inAccounts(transaction.account))
    .map((transaction) => ({
      transaction,
      entry: {
        date: Analytics.day(transaction.date),
        account: transaction.account ?? '',
        kind: transaction.kind,
        amount: toBase(transaction.amount, transaction.currency, transaction.fxRate),
        commission:
          transaction.commission === undefined
            ? undefined
            : Math.abs(toBase(transaction.commission, transaction.currency, transaction.fxRate)),
      } satisfies Analytics.Entry,
    }));
  const flows = Analytics.flowsOf(entries.map(({ entry }) => entry));

  const valuationPoint = (valuation: ValuationInfo): Analytics.NavPoint => ({
    date: Analytics.day(valuation.date),
    account: valuation.account ?? '',
    total: toBase(valuation.total, valuation.currency),
    cash: valuation.cash === undefined ? undefined : toBase(valuation.cash, valuation.currency),
  });
  const navPoints = navPointsOf({
    reported: input.valuations.filter(isReported).map(valuationPoint),
    storedComputed: input.valuations.filter((valuation) => !isReported(valuation)).map(valuationPoint),
    transactions: input.transactions,
    lots: input.lots,
    storedAccounts: storedAccountsOf(dashboardInput.lots),
    prices,
    base,
    today: input.today,
    rates,
    toBase,
  });
  const nav = Analytics.navWalk(navPoints, { accounts: selectedAccounts, until: input.today });
  const navSeries = nav.map((entry) => ({ date: entry.date, value: entry.total, observed: entry.observed }));
  const last = nav.at(-1);

  // Hero: the class filter narrows the value to the selected classes' holdings.
  const holdingsValue = sum(visibleLots.map(lotValue));
  const cash = view.classes ? 0 : (last?.cash ?? 0);
  const value = view.classes ? holdingsValue : (last?.total ?? holdingsValue);
  const netDeposits = sum(flows.map((flow) => flow.amount));
  const twr = Analytics.twrSeries(navSeries, Analytics.flowsByDate(flows));
  const twrTotal = twr.at(-1)?.value;
  const days =
    navSeries.length > 1 ? Analytics.daysBetween(navSeries[0].date, navSeries[navSeries.length - 1].date) : 0;
  const twrAnnualized = twrTotal === undefined ? undefined : Analytics.annualize(twrTotal, days);
  const mwr = last ? Analytics.xirr(Analytics.xirrFlows(flows, last.total, last.date)) : undefined;
  const simple = Analytics.simpleReturn(value, netDeposits);
  const pnl = netDeposits > 0 ? value - netDeposits : undefined;

  // Chart.
  const first = navSeries[0]?.date;
  const end = navSeries.at(-1)?.date;
  const start = first && end ? Analytics.rangeStart(view.range, first, end) : undefined;
  const chartRows = start ? Analytics.chartRows(view.mode, navSeries, flows, start) : [];

  // Holdings: one row per instrument across accounts.
  const byInstrument = new Map<string, LotInfo[]>();
  for (const lot of visibleLots) {
    byInstrument.set(lot.instrument, [...(byInstrument.get(lot.instrument) ?? []), lot]);
  }
  const holdings = [...byInstrument.entries()]
    .map(([instrument, lots]): HoldingRow => {
      const [lead] = lots;
      const unpriced = lots.every(isUnpriced);
      const baseValue = sum(lots.map(lotValue));
      const cost = lots.every((lot) => lot.costBasis === undefined)
        ? undefined
        : sum(lots.map((lot) => toBase(lot.costBasis ?? 0, lot.currency, lot.fxRate)));
      const unrealized = lots.every((lot) => lot.unrealizedPnl === undefined)
        ? undefined
        : sum(lots.map((lot) => toBase(lot.unrealizedPnl ?? 0, lot.currency, lot.fxRate)));
      return {
        id: instrument,
        instrument,
        symbol: lead.symbol,
        name: lead.name ?? lead.symbol,
        assetClass: classOf(lead),
        accounts: [...new Set(lots.map((lot) => accountName(lot.account)))].join(', '),
        quantity: Math.round(sum(lots.map((lot) => lot.quantity)) * 1000) / 1000,
        lastPrice: unpriced ? undefined : lead.markPrice,
        currency: lead.currency ?? base,
        value: baseValue,
        cost,
        unrealizedPnl: unrealized,
        weight: holdingsValue === 0 ? 0 : baseValue / holdingsValue,
        lots: lots.length,
        unpriced,
      };
    })
    .sort((left, right) => right.value - left.value);

  // Composition.
  const composition = (() => {
    switch (view.composition) {
      case 'assetClass':
        return Analytics.composition(visibleLots, classOf, lotValue);
      case 'account':
        return Analytics.composition(visibleLots, (lot) => accountName(lot.account), lotValue);
      case 'currency':
        return Analytics.composition(visibleLots, (lot) => lot.currency ?? base, lotValue);
      case 'holding':
        return Analytics.composition(
          holdings,
          (row) => row.symbol,
          (row) => row.value,
        );
    }
  })();

  // P&L.
  const scopedLots = input.lots.filter((lot) => inAccounts(lot.account) && inClasses(lot));
  const profitAndLoss = Analytics.profitAndLoss(
    entries.map(({ entry }) => entry),
    {
      unrealized: sum(
        scopedLots.filter((lot) => !lot.sold).map((lot) => toBase(lot.unrealizedPnl ?? 0, lot.currency, lot.fxRate)),
      ),
      realized: sum(
        scopedLots.filter((lot) => lot.sold).map((lot) => toBase(lot.realizedPnl ?? 0, lot.currency, lot.fxRate)),
      ),
    },
  );

  const returns: Figure[] = [
    { id: 'twr', value: twrTotal, percent: true },
    { id: 'twr-annualized', value: twrAnnualized, percent: true },
    { id: 'mwr', value: mwr, percent: true },
    { id: 'simple', value: simple, percent: true },
    {
      id: 'simple-annualized',
      value: simple === undefined ? undefined : Analytics.annualize(simple, days),
      percent: true,
    },
  ];

  const cashAndPnl: Figure[] = [
    { id: 'unrealized', value: profitAndLoss.unrealized },
    { id: 'realized', value: profitAndLoss.realized },
    { id: 'dividends', value: profitAndLoss.dividends },
    { id: 'tax', value: profitAndLoss.tax },
    { id: 'interest', value: profitAndLoss.interest },
    { id: 'fees', value: profitAndLoss.fees },
    { id: 'deposits', value: profitAndLoss.deposits },
    { id: 'withdrawals', value: profitAndLoss.withdrawals },
    { id: 'net-deposits', value: profitAndLoss.netDeposits },
  ];

  // Ledger.
  const tabKinds: ReadonlySet<string> | undefined =
    view.ledger === 'all' ? undefined : new Set<string>(Analytics.KIND_GROUPS[view.ledger]);
  const ledger = entries
    .filter(({ transaction }) => !tabKinds || tabKinds.has(transaction.kind))
    .map(({ transaction, entry }): LedgerRow => ({
      id: transaction.id,
      date: entry.date,
      account: accountName(transaction.account),
      kind: transaction.kind,
      instrument: transaction.symbol ?? '',
      quantity: transaction.quantity,
      price: transaction.price,
      amount: transaction.amount,
      currency: transaction.currency,
      baseAmount: entry.amount,
      note: transaction.description ?? transaction.counterparty ?? '',
    }))
    .sort((left, right) => right.date.localeCompare(left.date));

  return {
    baseCurrency: base,
    accountOptions,
    classOptions,
    filtered: view.accounts !== undefined || view.classes !== undefined,
    hero: {
      value,
      equity: value - cash,
      cash,
      pnl,
      pnlPercent: simple,
      twrAnnualized,
      mwr: view.accounts === undefined && view.classes === undefined ? mwr : undefined,
      unpriced: holdings.filter((row) => row.unpriced).length,
    },
    chart: { rows: chartRows, start, end },
    composition,
    holdings,
    returns,
    cashAndPnl,
    quarters: Analytics.quarterly(navSeries, flows),
    fees: Analytics.costsBy(
      entries.map(({ entry }) => entry),
      (entry) => accountName(entry.account),
    ),
    ledger,
    activity: [
      ...Analytics.flowsByDate(entries.map(({ entry }) => ({ date: entry.date, account: entry.account, amount: 1 }))),
    ].map(([date, value]) => ({ date, value })),
    rates,
  };
};
