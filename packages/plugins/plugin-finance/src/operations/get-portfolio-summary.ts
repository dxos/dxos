//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Filter } from '@dxos/echo';

import { Finance, FinanceOperation } from '#types';

import * as Analytics from '../analytics/Analytics.ts';
import {
  type LotInfo,
  type PriceInput,
  type TransactionInfo,
  isReported,
  navPointsOf,
  positionsOf,
  storedAccountsOf,
} from '../dashboard/model.ts';
import * as Ledger from '../ledger/Ledger.ts';
import * as PriceCache from '../prices/PriceCache.ts';

const transactionInfo = (transaction: Finance.Transaction): TransactionInfo => ({
  id: transaction.id,
  date: transaction.date,
  kind: transaction.kind,
  amount: transaction.amount,
  currency: transaction.currency,
  fxRate: transaction.fxRate,
  account: transaction.account ? Ledger.targetId(transaction.account) : undefined,
  instrument: transaction.instrument ? Ledger.targetId(transaction.instrument) : undefined,
  symbol: transaction.symbol,
  quantity: transaction.quantity,
  price: transaction.price,
});

const lotInfo = (lot: Finance.Lot): LotInfo => ({
  instrument: Ledger.targetId(lot.instrument),
  symbol: lot.symbol,
  account: lot.account ? Ledger.targetId(lot.account) : undefined,
  quantity: lot.quantity,
  value: lot.value,
  markPrice: lot.markPrice,
  costBasis: lot.costBasis,
  unrealizedPnl: lot.unrealizedPnl,
  sold: lot.sold,
  currency: lot.currency,
  fxRate: lot.fxRate,
});

/** One instrument's open position in one currency, summed over the positions shown for it. */
type HoldingSummary = {
  readonly symbol: string;
  readonly quantity: number;
  readonly value: number;
  readonly costBasis?: number;
  readonly unrealizedPnl?: number;
  readonly currency: string;
  readonly baseValue: number;
};

const sumDefined = (left: number | undefined, right: number | undefined): number | undefined =>
  left === undefined && right === undefined ? undefined : (left ?? 0) + (right ?? 0);

/** Open positions summed per instrument and currency, largest base value first. */
const holdingsOf = (
  positions: readonly LotInfo[],
  baseCurrency: string,
  convert: (amount: number, currency: string | undefined, fxRate?: number) => number,
): HoldingSummary[] => {
  const groups = new Map<string, HoldingSummary>();
  for (const lot of positions) {
    if (lot.sold) {
      continue;
    }
    const currency = lot.currency ?? baseCurrency;
    const key = `${lot.instrument}|${currency}`;
    const value = lot.value ?? (lot.markPrice ?? 0) * lot.quantity;
    const held = groups.get(key);
    groups.set(key, {
      symbol: lot.symbol,
      quantity: (held?.quantity ?? 0) + lot.quantity,
      value: (held?.value ?? 0) + value,
      costBasis: sumDefined(held?.costBasis, lot.costBasis),
      unrealizedPnl: sumDefined(held?.unrealizedPnl, lot.unrealizedPnl),
      currency,
      baseValue: (held?.baseValue ?? 0) + convert(value, currency, lot.fxRate),
    });
  }
  return [...groups.values()].sort((left, right) => right.baseValue - left.baseValue);
};

/** Rate to base: one for the base currency, else today's cached rate, else the row's own rate. */
const toBase =
  (baseCurrency: string, prices?: PriceInput, today?: string) =>
  (amount: number, currency: string | undefined, fxRate?: number) => {
    if (currency === undefined || currency === baseCurrency) {
      return amount;
    }
    const cached = prices && today ? PriceCache.rateOn(prices.fx, currency, baseCurrency, today) : undefined;
    return amount * (cached ?? fxRate ?? 1);
  };

const handler: Operation.WithHandler<typeof FinanceOperation.GetPortfolioSummary> =
  FinanceOperation.GetPortfolioSummary.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ portfolio: portfolioRef }) {
        const portfolio = yield* Database.load(portfolioRef);
        const baseCurrency = portfolio.baseCurrency ?? 'USD';
        const { transactions, valuations, orphaned } = yield* Ledger.historyOf(portfolio);
        const lots = yield* Ledger.lotsOf(portfolio);
        // Only the feeds of what this portfolio holds or held, and the currency pairs, are read.
        const held = new Set([
          ...lots.map((lot) => Ledger.targetId(lot.instrument)),
          ...transactions.flatMap((transaction) =>
            transaction.instrument ? [Ledger.targetId(transaction.instrument)] : [],
          ),
        ]);
        const book = yield* PriceCache.load(
          (yield* Database.query(Filter.type(Finance.Instrument)).run).filter(
            (instrument) => held.has(instrument.id) || Finance.isFxInstrument(instrument),
          ),
        );
        const prices: PriceInput | undefined = book.closes.size > 0 ? book : undefined;
        const today = yield* PriceCache.today;
        const infos = transactions.map(transactionInfo);
        const stored = lots.map(lotInfo);
        // The dashboard's positions, through the same function: an account without lots holds what its trades imply.
        const shown = positionsOf(stored, infos, prices, baseCurrency, today);
        const convert = toBase(baseCurrency, prices, today);
        const positions = holdingsOf(shown, baseCurrency, convert);
        const point = (valuation: Finance.Valuation) => ({
          date: valuation.date.slice(0, 10),
          account: valuation.account ? Ledger.targetId(valuation.account) : '',
          total: convert(valuation.total, valuation.currency),
          ...(valuation.cash === undefined ? {} : { cash: convert(valuation.cash, valuation.currency) }),
        });
        // The dashboard's rule, through the same function, so the two never disagree on a portfolio's value.
        const nav = Analytics.navWalk(
          navPointsOf({
            reported: valuations.filter(isReported).map(point),
            storedComputed: valuations.filter((valuation) => !isReported(valuation)).map(point),
            transactions: infos,
            lots: shown,
            storedAccounts: storedAccountsOf(stored),
            prices,
            base: baseCurrency,
            today,
            toBase: convert,
          }),
          { until: today },
        );
        const latest = nav.at(-1);
        const invested = positions.reduce((total, holding) => total + holding.baseValue, 0);
        return {
          baseCurrency,
          total: latest?.total ?? invested,
          invested,
          ...(latest?.cash === undefined ? {} : { cash: latest.cash }),
          holdings: positions.map(({ symbol, quantity, value, costBasis, unrealizedPnl, currency, baseValue }) => ({
            symbol,
            quantity,
            value,
            currency,
            baseValue,
            ...(quantity > 0 && value === 0 ? { unpriced: true } : {}),
            ...(costBasis !== undefined ? { costBasis } : {}),
            ...(unrealizedPnl !== undefined ? { unrealizedPnl } : {}),
          })),
          allocation: Analytics.composition(
            positions,
            (holding) => holding.currency,
            (holding) => holding.baseValue,
          ),
          transactions: transactions.length,
          ...(orphaned.transactions.length > 0 ? { orphanedTransactions: orphaned.transactions.length } : {}),
          ...(orphaned.valuations.length > 0 ? { orphanedValuations: orphaned.valuations.length } : {}),
          ...(latest && (valuations.length > 0 || prices) ? { valuedAt: latest.date } : {}),
        };
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
