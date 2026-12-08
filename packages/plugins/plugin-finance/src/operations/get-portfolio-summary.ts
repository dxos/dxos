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
  lotsFromTransactions,
  markLots,
  navPointsOf,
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
  sold: lot.sold,
  currency: lot.currency,
  fxRate: lot.fxRate,
});

/** What the summary reads of a holding, whether from lots or derived from trades. */
type HoldingSummary = Pick<
  Ledger.Holding,
  'symbol' | 'quantity' | 'value' | 'costBasis' | 'unrealizedPnl' | 'currency' | 'baseValue'
>;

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
        // A portfolio recorded from documents has no lots: its positions are what its trades imply, as the dashboard shows.
        const derived = lotsFromTransactions(transactions.map(transactionInfo));
        const positions: readonly HoldingSummary[] =
          lots.length > 0
            ? Ledger.holdings(lots, baseCurrency)
            : (prices ? markLots(derived, prices, baseCurrency, today) : derived).map((lot) => ({
                symbol: lot.symbol,
                quantity: lot.quantity,
                value: lot.value ?? 0,
                costBasis: lot.costBasis,
                unrealizedPnl: lot.unrealizedPnl,
                currency: lot.currency ?? baseCurrency,
                baseValue: toBase(baseCurrency)(lot.value ?? 0, lot.currency, lot.fxRate),
              }));
        const convert = toBase(baseCurrency, prices, today);
        const point = (valuation: Finance.Valuation) => ({
          date: valuation.date.slice(0, 10),
          account: valuation.account ? Ledger.targetId(valuation.account) : '',
          total: convert(valuation.total, valuation.currency),
          ...(valuation.cash === undefined ? {} : { cash: convert(valuation.cash, valuation.currency) }),
        });
        const infos = transactions.map(transactionInfo);
        // The dashboard's rule, through the same function, so the two never disagree on a portfolio's value.
        const nav = Analytics.navWalk(
          navPointsOf({
            reported: valuations.filter(isReported).map(point),
            storedComputed: valuations.filter((valuation) => !isReported(valuation)).map(point),
            transactions: infos,
            lots:
              lots.length > 0 ? lots.map(lotInfo) : prices ? markLots(derived, prices, baseCurrency, today) : derived,
            storedLots: lots.length > 0,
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
          holdings: positions.map(({ symbol, quantity, value, costBasis, unrealizedPnl, currency }) => ({
            symbol,
            quantity,
            value,
            currency,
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
