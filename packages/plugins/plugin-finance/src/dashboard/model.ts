//
// Copyright 2026 DXOS.org
//

import * as Analytics from '../analytics/Analytics.ts';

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
};

/** Everything the dashboard computes from. */
export type DashboardInput = {
  readonly baseCurrency: string;
  readonly accounts: readonly AccountInfo[];
  readonly lots: readonly LotInfo[];
  readonly transactions: readonly TransactionInfo[];
  readonly valuations: readonly ValuationInfo[];
  /** Today, ISO date; the NAV walk runs to it. */
  readonly today: string;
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

export type HoldingRow = {
  readonly id: string;
  readonly instrument: string;
  readonly symbol: string;
  readonly name: string;
  readonly assetClass: string;
  readonly accounts: string;
  readonly quantity: number;
  readonly lastPrice?: number;
  readonly currency: string;
  readonly value: number;
  readonly cost?: number;
  readonly unrealizedPnl?: number;
  readonly weight: number;
  readonly lots: number;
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
 * Whether a transaction changes a position's share count: a trade, or a zero-cash `other` row (a split, a merger's
 * share leg) whose signed quantity is the shares it adds or removes.
 */
const movesShares = (transaction: TransactionInfo): boolean =>
  Boolean(transaction.symbol) &&
  Boolean(transaction.quantity) &&
  (transaction.kind === 'buy' ||
    transaction.kind === 'sell' ||
    (transaction.kind === 'other' && transaction.amount === 0));

const positionKey = (transaction: TransactionInfo) =>
  `${transaction.account ?? ''}|${transaction.instrument ?? transaction.symbol}`;

/** Applies one share-moving transaction to its position. */
const applyToPosition = (position: Position | undefined, transaction: TransactionInfo): Position => {
  const state = position ?? { quantity: 0, cost: 0, markPrice: 0, last: transaction };
  const signed = transaction.quantity ?? 0;
  const shares = Math.abs(signed);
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

/** Computes every panel of the dashboard from its input and the viewer's choices. */
export const buildDashboard = (dashboardInput: DashboardInput, view: DashboardView): DashboardModel => {
  const input =
    dashboardInput.lots.length > 0
      ? dashboardInput
      : { ...dashboardInput, lots: lotsFromTransactions(dashboardInput.transactions) };
  const base = input.baseCurrency;
  const rates = Analytics.latestRates([
    ...input.lots.map((lot) => ({ ...lot, date: input.today })),
    ...input.transactions,
  ]);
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

  /** Today's value per account without valuations: its holdings plus the cash its ledger leaves. */
  const valueFromLedger = (): Analytics.NavPoint[] => {
    const cashByAccount = new Map<string, number>();
    for (const { entry } of entries) {
      cashByAccount.set(entry.account, (cashByAccount.get(entry.account) ?? 0) + entry.amount);
    }
    const accounts = new Set([...cashByAccount.keys(), ...accountValues.map((slice) => slice.group)]);
    return [...accounts].map((account) => {
      const cash = cashByAccount.get(account) ?? 0;
      const holdings = accountValues.find((slice) => slice.group === account)?.value ?? 0;
      return { date: input.today, account, total: holdings + cash, cash };
    });
  };

  // NAV: valuations where there are any; otherwise the history the ledger implies, ending with today's holdings, so a
  // portfolio without statements still has a value and a chart.
  const navPoints: Analytics.NavPoint[] =
    input.valuations.length > 0
      ? input.valuations.map((valuation) => ({
          date: valuation.date,
          account: valuation.account ?? '',
          total: toBase(valuation.total, valuation.currency),
          cash: valuation.cash === undefined ? undefined : toBase(valuation.cash, valuation.currency),
        }))
      : [
          ...navFromTransactions(
            entries.map(({ transaction }) => transaction),
            toBase,
          ),
          ...valueFromLedger(),
        ];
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
        lastPrice: lead.markPrice,
        currency: lead.currency ?? base,
        value: baseValue,
        cost,
        unrealizedPnl: unrealized,
        weight: holdingsValue === 0 ? 0 : baseValue / holdingsValue,
        lots: lots.length,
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
