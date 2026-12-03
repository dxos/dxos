//
// Copyright 2026 DXOS.org
//

import { type LotInfo, type TransactionInfo, lotsFromTransactions } from './model.ts';

/** The instrument a position is built for: matched by id, or by symbol for rows that name no instrument. */
export type PositionInstrument = { readonly id: string; readonly symbol?: string };

/** One point of the position over time: its value at that day's price against the cost still invested. */
export type PositionPoint = { readonly date: string; readonly value: number; readonly cost: number };

export type PositionModel = {
  readonly quantity: number;
  readonly value?: number;
  readonly cost?: number;
  readonly markPrice?: number;
  readonly unrealized?: number;
  readonly realized: number;
  readonly dividends: number;
  readonly tax: number;
  readonly fees: number;
  /** Price return plus income, over everything ever invested in it. */
  readonly totalReturn?: number;
  readonly currency?: string;
  /** Account ids holding or having traded it. */
  readonly accounts: readonly string[];
  /** Every transaction naming it, newest first. */
  readonly transactions: readonly TransactionInfo[];
  readonly series: readonly PositionPoint[];
};

const TRADE_KINDS = new Set(['buy', 'sell']);

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

const priceOf = (trade: TransactionInfo): number | undefined =>
  trade.price ?? (trade.quantity ? Math.abs(trade.amount) / Math.abs(trade.quantity) : undefined);

/**
 * The viewer's position in one instrument across every portfolio in the space: open quantity, value and cost from its
 * lots (or, without lots, from its trades at average cost), realized P&L and income from its transactions, and the
 * position's value at each trade's price over time.
 */
export const buildPosition = ({
  instrument,
  lots,
  transactions,
  today,
}: {
  instrument: PositionInstrument;
  lots: readonly LotInfo[];
  transactions: readonly TransactionInfo[];
  today: string;
}): PositionModel => {
  const matches = (id: string | undefined, symbol: string | undefined) =>
    id ? id === instrument.id : instrument.symbol !== undefined && symbol === instrument.symbol;
  const own = transactions.filter((transaction) => matches(transaction.instrument, transaction.symbol));
  const trades = own
    .filter((transaction) => TRADE_KINDS.has(transaction.kind) && transaction.quantity)
    .sort((left, right) => left.date.localeCompare(right.date));
  const ownLots = lots.filter((lot) => matches(lot.instrument, lot.symbol));
  const openLots = ownLots.filter((lot) => !lot.sold && lot.quantity > 0);

  // Average cost over the trades: the running quantity and cost basis, and what each sale realized.
  let quantity = 0;
  let cost = 0;
  let realized = 0;
  const series: PositionPoint[] = [];
  for (const trade of trades) {
    const shares = Math.abs(trade.quantity ?? 0);
    const price = priceOf(trade) ?? 0;
    if (trade.kind === 'buy') {
      quantity += shares;
      cost += shares * price + Math.abs(trade.commission ?? 0);
    } else if (quantity > 0) {
      const sold = Math.min(shares, quantity);
      const basis = (cost / quantity) * sold;
      realized += sold * price - Math.abs(trade.commission ?? 0) - basis;
      cost -= basis;
      quantity -= sold;
    }
    const point = { date: trade.date, value: quantity * price, cost };
    // Several trades on one day leave the day's last state.
    if (series[series.length - 1]?.date === trade.date) {
      series[series.length - 1] = point;
    } else {
      series.push(point);
    }
  }

  const derived = openLots.length > 0 ? openLots : lotsFromTransactions(trades);
  const held = sum(derived.map((lot) => lot.quantity));
  const latest = [...derived].sort((left, right) => (right.acquired ?? '').localeCompare(left.acquired ?? ''))[0];
  const markPrice = latest?.markPrice ?? (trades.length > 0 ? priceOf(trades[trades.length - 1]) : undefined);
  const value =
    derived.length > 0 ? sum(derived.map((lot) => lot.value ?? lot.quantity * (markPrice ?? 0))) : undefined;
  const heldCost = derived.every((lot) => lot.costBasis !== undefined)
    ? sum(derived.map((lot) => lot.costBasis ?? 0))
    : undefined;
  if (trades.length === 0) {
    // Lots alone (a connector that reports positions, not trades): realized P&L comes from closed lots.
    realized = sum(ownLots.map((lot) => lot.realizedPnl ?? 0));
  }
  if (value !== undefined && heldCost !== undefined && series[series.length - 1]?.date !== today) {
    series.push({ date: today, value, cost: heldCost });
  }

  const income = (kind: string) => sum(own.filter((row) => row.kind === kind).map((row) => row.amount));
  const dividends = income('dividend');
  const tax = income('tax');
  const fees = income('fee') - sum(trades.map((trade) => Math.abs(trade.commission ?? 0)));
  const unrealized = value !== undefined && heldCost !== undefined ? value - heldCost : undefined;
  const invested = sum(trades.filter((trade) => trade.kind === 'buy').map((trade) => Math.abs(trade.amount)));
  const totalReturn =
    invested > 0 && unrealized !== undefined ? (unrealized + realized + dividends + tax) / invested : undefined;

  return {
    quantity: held,
    value,
    cost: heldCost,
    markPrice,
    unrealized,
    realized,
    dividends,
    tax,
    fees,
    totalReturn,
    currency: latest?.currency ?? trades[0]?.currency,
    accounts: [...new Set([...own, ...ownLots].flatMap((row) => (row.account ? [row.account] : [])))],
    transactions: [...own].sort((left, right) => right.date.localeCompare(left.date)),
    series,
  };
};
