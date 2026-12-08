//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

/**
 * Portfolio analytics over plain data: daily NAV walks, external flows, net deposits, time- and money-weighted returns,
 * P&L buckets, composition and calendar breakdowns. Every amount is in the portfolio's base currency; callers convert
 * with {@link toBase} first. Dates are ISO `YYYY-MM-DD`.
 */

//
// Dates
//

const DAY_MS = 86_400_000;

/** The ISO date (`YYYY-MM-DD`) of an ISO date or date-time. */
export const day = (date: string): string => date.slice(0, 10);

/** `date` moved by `days` (negative moves back). */
export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${day(date)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** Whole days from `from` to `to`. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${day(to)}T00:00:00Z`) - Date.parse(`${day(from)}T00:00:00Z`)) / DAY_MS);

/** Every date from `from` to `to`, inclusive. */
export const dateRange = (from: string, to: string): string[] => {
  const count = daysBetween(from, to);
  return count < 0 ? [] : Array.from({ length: count + 1 }, (_, index) => addDays(from, index));
};

/** The calendar quarter of a date, e.g. `2026-Q3`. */
export const quarterOf = (date: string): string =>
  `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;

/** The calendar month of a date, e.g. `2026-09`. */
export const monthOf = (date: string): string => date.slice(0, 7);

export const RANGES = ['all', '5y', '3y', '1y', 'ytd', '6m'] as const;
export type Range = (typeof RANGES)[number];

/** The first date a range shows, ending at `last`; `all` starts at `first`. */
export const rangeStart = (range: Range, first: string, last: string): string => {
  const start = (() => {
    switch (range) {
      case 'all':
        return first;
      case 'ytd':
        return `${last.slice(0, 4)}-01-01`;
      case '6m':
        return addDays(last, -182);
      case '1y':
        return addDays(last, -365);
      case '3y':
        return addDays(last, -3 * 365);
      case '5y':
        return addDays(last, -5 * 365);
    }
  })();
  return start < first ? first : start;
};

//
// Currency
//

/** Converts an amount to base currency: its own rate when it carries one, else the latest known rate for its currency. */
export const toBase = (
  amount: number,
  currency: string,
  base: string,
  rates: Readonly<Record<string, number>>,
  fxRate?: number,
): number => {
  if (currency.toUpperCase() === base.toUpperCase()) {
    return amount;
  }
  return amount * (fxRate ?? rates[currency.toUpperCase()] ?? 1);
};

/** The latest rate to base per currency, from dated amounts that carry one. */
export const latestRates = (
  entries: ReadonlyArray<{ readonly date?: string; readonly currency?: string; readonly fxRate?: number }>,
): Record<string, number> => {
  const latest = new Map<string, { date: string; rate: number }>();
  for (const { date = '', currency, fxRate } of entries) {
    if (!currency || fxRate === undefined || fxRate <= 0) {
      continue;
    }
    const code = currency.toUpperCase();
    const known = latest.get(code);
    if (!known || date >= known.date) {
      latest.set(code, { date, rate: fxRate });
    }
  }
  return Object.fromEntries([...latest.entries()].map(([code, { rate }]) => [code, rate]));
};

//
// Ledger rows
//

/** The transaction kinds that move money into or out of the portfolio from outside it. */
export const EXTERNAL_FLOW_KINDS: ReadonlySet<string> = new Set(['deposit', 'withdrawal', 'transfer']);

/** Transaction kind groups the ledger's type tabs filter by. */
export const KIND_GROUPS = {
  trades: ['buy', 'sell'],
  cash: ['deposit', 'withdrawal', 'transfer'],
  income: ['dividend', 'interest', 'refund'],
  costs: ['fee', 'tax'],
  spending: ['payment'],
} as const satisfies Record<string, readonly string[]>;
export type KindGroup = keyof typeof KIND_GROUPS;

/** A transaction in base currency. */
export type Entry = {
  readonly date: string;
  readonly account: string;
  readonly kind: string;
  /** Signed cash effect in base currency. */
  readonly amount: number;
  /** Commission in base currency, as a positive cost. */
  readonly commission?: number;
};

/** A cash flow into (positive) or out of (negative) an account from outside the portfolio. */
export type Flow = { readonly date: string; readonly account: string; readonly amount: number };

/** The external flows among `entries`. */
export const flowsOf = (entries: ReadonlyArray<Entry>): Flow[] =>
  entries
    .filter((entry) => EXTERNAL_FLOW_KINDS.has(entry.kind))
    .map(({ date, account, amount }) => ({ date: day(date), account, amount }));

/** Flows summed per date. */
export const flowsByDate = (flows: ReadonlyArray<Flow>): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const flow of flows) {
    totals.set(flow.date, (totals.get(flow.date) ?? 0) + flow.amount);
  }
  return totals;
};

//
// Series
//

/**
 * A dated value. `observed: false` marks a value carried forward from an earlier day rather than measured on this one;
 * a point without the flag counts as measured.
 */
export type Point = { readonly date: string; readonly value: number; readonly observed?: boolean };

/** One account's value on one day. */
export type NavPoint = {
  readonly date: string;
  readonly account: string;
  readonly total: number;
  readonly cash?: number;
};

/** The portfolio's value on one day: its total, cash, and each account's total. */
export type NavDay = {
  readonly date: string;
  readonly total: number;
  readonly cash: number;
  readonly accounts: Readonly<Record<string, number>>;
  /** Whether any selected account was valued on this day, rather than every value carried forward. */
  readonly observed: boolean;
};

/**
 * The daily value of the selected accounts from the first valuation to `until`: each account's last known valuation
 * is carried forward over days without one (weekends, holidays, sparse statements).
 */
export const navWalk = (
  points: ReadonlyArray<NavPoint>,
  { accounts, until }: { readonly accounts?: ReadonlySet<string>; readonly until?: string } = {},
): NavDay[] => {
  const selected = points.filter((point) => !accounts || accounts.has(point.account));
  if (selected.length === 0) {
    return [];
  }
  const byDate = new Map<string, NavPoint[]>();
  for (const point of selected) {
    const date = day(point.date);
    byDate.set(date, [...(byDate.get(date) ?? []), point]);
  }
  const dates = [...byDate.keys()].sort();
  const last = until && until > dates[dates.length - 1] ? until : dates[dates.length - 1];
  const current = new Map<string, NavPoint>();
  return dateRange(dates[0], last).map((date) => {
    const measured = byDate.get(date) ?? [];
    for (const point of measured) {
      current.set(point.account, point);
    }
    const values = [...current.values()];
    return {
      date,
      observed: measured.length > 0,
      total: values.reduce((sum, point) => sum + point.total, 0),
      cash: values.reduce((sum, point) => sum + (point.cash ?? 0), 0),
      accounts: Object.fromEntries(values.map((point) => [point.account, point.total])),
    };
  });
};

/** Cumulative net deposits on each of `dates`. */
export const netDepositsSeries = (flows: ReadonlyArray<Flow>, dates: ReadonlyArray<string>): Point[] => {
  const sorted = [...flows].sort((left, right) => left.date.localeCompare(right.date));
  let index = 0;
  let total = 0;
  return dates.map((date) => {
    while (index < sorted.length && sorted[index].date <= date) {
      total += sorted[index].amount;
      index++;
    }
    return { date, value: total };
  });
};

/** A day's return larger than this is a data artefact (a missing valuation, a late statement), not performance. */
const MAX_DAILY_MOVE = 0.5;

/** Below this value an account is still being funded, and its daily returns are noise. */
const MIN_NAV = 1;

/**
 * Cumulative time-weighted return on each day of `nav`: returns `(V_t − cf − V_prev) / V_prev` between measured values,
 * chained, so deposits and withdrawals do not count as performance. A day whose value was carried forward is not
 * measured: its flows wait for the next measured day, since the value they moved has not been seen yet. The leading
 * near-zero ramp is skipped and moves above 50% between measurements are treated as artefacts.
 */
export const twrSeries = (nav: ReadonlyArray<Point>, flows: ReadonlyMap<string, number>): Point[] => {
  let growth = 1;
  let previous: number | undefined;
  let pending = 0;
  return nav.map((point) => {
    const flow = flows.get(point.date) ?? 0;
    if (previous === undefined) {
      previous = point.value;
    } else if (point.observed === false) {
      pending += flow;
    } else {
      if (previous >= MIN_NAV) {
        const change = (point.value - pending - flow - previous) / previous;
        if (Math.abs(change) <= MAX_DAILY_MOVE) {
          growth *= 1 + change;
        }
      }
      previous = point.value;
      pending = 0;
    }
    return { date: point.date, value: growth - 1 };
  });
};

/** A total return over `days` as a yearly rate; undefined under a month, where annualizing exaggerates. */
export const annualize = (total: number, days: number): number | undefined =>
  days < 30 || total <= -1 ? undefined : Math.pow(1 + total, 365.25 / days) - 1;

/**
 * The money-weighted return (XIRR): the yearly rate at which the dated cash flows net to zero. Amounts are from the
 * investor's side — contributions negative, withdrawals and the final value positive. Newton's method, falling back to
 * bisection; undefined when the flows have no sign change.
 */
export const xirr = (
  cashflows: ReadonlyArray<{ readonly date: string; readonly amount: number }>,
): number | undefined => {
  if (cashflows.length < 2) {
    return undefined;
  }
  const hasNegative = cashflows.some((flow) => flow.amount < 0);
  const hasPositive = cashflows.some((flow) => flow.amount > 0);
  if (!hasNegative || !hasPositive) {
    return undefined;
  }
  const first = cashflows.reduce((min, flow) => (flow.date < min ? flow.date : min), cashflows[0].date);
  const years = cashflows.map((flow) => daysBetween(first, flow.date) / 365.25);
  const npv = (rate: number) =>
    cashflows.reduce((sum, flow, index) => sum + flow.amount / Math.pow(1 + rate, years[index]), 0);
  const derivative = (rate: number) =>
    cashflows.reduce(
      (sum, flow, index) => sum - (years[index] * flow.amount) / Math.pow(1 + rate, years[index] + 1),
      0,
    );

  let rate = 0.1;
  for (let iteration = 0; iteration < 50; iteration++) {
    const value = npv(rate);
    const slope = derivative(rate);
    if (Math.abs(value) < 1e-7) {
      return rate;
    }
    if (slope === 0 || !Number.isFinite(slope)) {
      break;
    }
    const next = rate - value / slope;
    if (!Number.isFinite(next) || next <= -0.999) {
      break;
    }
    if (Math.abs(next - rate) < 1e-10) {
      return next;
    }
    rate = next;
  }

  let low = -0.999;
  let high = 10;
  if (npv(low) * npv(high) > 0) {
    return undefined;
  }
  for (let iteration = 0; iteration < 200; iteration++) {
    const mid = (low + high) / 2;
    if (npv(low) * npv(mid) <= 0) {
      high = mid;
    } else {
      low = mid;
    }
  }
  return (low + high) / 2;
};

/** The cash flows XIRR reads: each external flow from the investor's side, then the value at `date`. */
export const xirrFlows = (flows: ReadonlyArray<Flow>, value: number, date: string) => [
  ...flows.map((flow) => ({ date: flow.date, amount: -flow.amount })),
  { date, amount: value },
];

/** `(value − net deposits) / net deposits`; undefined with nothing deposited. */
export const simpleReturn = (value: number, netDeposits: number): number | undefined =>
  netDeposits > 0 ? (value - netDeposits) / netDeposits : undefined;

//
// Chart
//

export const CHART_MODES = ['value', 'twr', 'return'] as const;
export type ChartMode = (typeof CHART_MODES)[number];

/** One day of the main chart: the portfolio and its net deposits (value mode only). */
export type ChartRow = { readonly date: string; readonly portfolio: number; readonly deposits?: number };

/**
 * The main chart's series from `start`, re-based to the first visible day: value mode shows value and net deposits;
 * TWR mode `(1+T_i)/(1+T_start) − 1`; return mode the gain over the value at `start` plus the flows since.
 */
export const chartRows = (
  mode: ChartMode,
  nav: ReadonlyArray<Point>,
  flows: ReadonlyArray<Flow>,
  start: string,
): ChartRow[] => {
  const visible = nav.filter((point) => point.date >= start);
  if (visible.length === 0) {
    return [];
  }
  switch (mode) {
    case 'value': {
      const deposits = netDepositsSeries(
        flows,
        visible.map((point) => point.date),
      );
      return visible.map((point, index) => ({
        date: point.date,
        portfolio: point.value,
        deposits: deposits[index].value,
      }));
    }
    case 'twr': {
      const twr = twrSeries(visible, flowsByDate(flows));
      return twr.map((point) => ({ date: point.date, portfolio: point.value }));
    }
    case 'return': {
      const since = flows.filter((flow) => flow.date > start);
      const startValue = visible[0].value;
      return visible.map((point) => {
        const invested =
          startValue + since.filter((flow) => flow.date <= point.date).reduce((sum, flow) => sum + flow.amount, 0);
        return { date: point.date, portfolio: invested > 0 ? (point.value - invested) / invested : 0 };
      });
    }
  }
};

//
// P&L
//

/** Where a portfolio's gains and costs came from, in base currency. Costs are positive numbers. */
export type ProfitAndLoss = {
  readonly unrealized: number;
  readonly realized: number;
  readonly dividends: number;
  readonly interest: number;
  readonly tax: number;
  readonly fees: number;
  readonly deposits: number;
  readonly withdrawals: number;
  readonly netDeposits: number;
};

/** P&L buckets from the ledger and the lots' unrealized and realized gains. */
export const profitAndLoss = (
  entries: ReadonlyArray<Entry>,
  lots: { readonly unrealized: number; readonly realized: number },
): ProfitAndLoss => {
  let dividends = 0;
  let interest = 0;
  let tax = 0;
  let fees = 0;
  let deposits = 0;
  let withdrawals = 0;
  for (const entry of entries) {
    fees += entry.commission ?? 0;
    switch (entry.kind) {
      case 'dividend':
        dividends += entry.amount;
        break;
      case 'interest':
        interest += entry.amount;
        break;
      case 'tax':
        tax -= entry.amount;
        break;
      case 'fee':
        fees -= entry.amount;
        break;
      case 'deposit':
      case 'transfer':
        if (entry.amount >= 0) {
          deposits += entry.amount;
        } else {
          withdrawals -= entry.amount;
        }
        break;
      case 'withdrawal':
        withdrawals -= entry.amount;
        break;
    }
  }
  return {
    unrealized: lots.unrealized,
    realized: lots.realized,
    dividends,
    interest,
    tax,
    fees,
    deposits,
    withdrawals,
    netDeposits: deposits - withdrawals,
  };
};

/** Costs grouped by `groupOf` (an account, or a cost category), largest first. */
export const costsBy = (
  entries: ReadonlyArray<Entry>,
  groupOf: (entry: Entry) => string,
): { readonly group: string; readonly value: number }[] => {
  const totals = new Map<string, number>();
  for (const entry of entries) {
    const cost = (entry.kind === 'fee' ? -entry.amount : 0) + (entry.commission ?? 0);
    if (cost !== 0) {
      totals.set(groupOf(entry), (totals.get(groupOf(entry)) ?? 0) + cost);
    }
  }
  return [...totals.entries()]
    .map(([group, value]) => ({ group, value }))
    .sort((left, right) => right.value - left.value);
};

//
// Composition
//

/** A share of a portfolio's value. */
export type Slice = { readonly group: string; readonly value: number; readonly weight: number };

/** Values summed by `groupOf`, with each group's weight of the total, largest first. */
export const composition = <T>(
  entries: ReadonlyArray<T>,
  groupOf: (entry: T) => string,
  valueOf: (entry: T) => number,
): Slice[] => {
  const totals = new Map<string, number>();
  for (const entry of entries) {
    const group = groupOf(entry);
    totals.set(group, (totals.get(group) ?? 0) + valueOf(entry));
  }
  const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
  return [...totals.entries()]
    .map(([group, value]) => ({ group, value, weight: total === 0 ? 0 : value / total }))
    .sort((left, right) => right.value - left.value);
};

//
// Calendar breakdowns
//

/** One calendar quarter's performance. */
export type Quarter = {
  readonly quarter: string;
  readonly start: number;
  readonly flows: number;
  readonly end: number;
  /** `ΔV − flows`. */
  readonly gain: number;
  /** Time-weighted return within the quarter. */
  readonly twr: number;
};

/** Per calendar quarter: start and end value, net flows, gain and time-weighted return. */
export const quarterly = (nav: ReadonlyArray<Point>, flows: ReadonlyArray<Flow>): Quarter[] => {
  const byQuarter = new Map<string, Point[]>();
  for (const point of nav) {
    const quarter = quarterOf(point.date);
    byQuarter.set(quarter, [...(byQuarter.get(quarter) ?? []), point]);
  }
  const daily = flowsByDate(flows);
  const quarters = [...byQuarter.keys()].sort();
  return quarters.map((quarter, index) => {
    const points = byQuarter.get(quarter) ?? [];
    // A quarter starts at the previous quarter's close, so returns chain across quarters.
    const previous = index > 0 ? byQuarter.get(quarters[index - 1])?.at(-1) : undefined;
    const series = previous ? [previous, ...points] : points;
    const start = series[0].value;
    const end = series[series.length - 1].value;
    const inQuarter = flows.filter((flow) => quarterOf(flow.date) === quarter);
    const net = inQuarter.reduce((sum, flow) => sum + flow.amount, 0);
    const twr = twrSeries(series, daily).at(-1)?.value ?? 0;
    return { quarter, start, flows: net, end, gain: end - start - net, twr };
  });
};

/** Cumulative external flows per month and account, oldest first; each row holds every account's running total. */
export const cumulativeFlows = (
  flows: ReadonlyArray<Flow>,
): { readonly month: string; readonly totals: Readonly<Record<string, number>> }[] => {
  const months = [...new Set(flows.map((flow) => monthOf(flow.date)))].sort();
  const running: Record<string, number> = {};
  return months.map((month) => {
    for (const flow of flows.filter((candidate) => monthOf(candidate.date) === month)) {
      running[flow.account] = (running[flow.account] ?? 0) + flow.amount;
    }
    return { month, totals: { ...running } };
  });
};
