//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { Finance, FinanceOperation } from '#types';

import * as Analytics from '../analytics/Analytics.ts';
import * as Ledger from '../ledger/Ledger.ts';

const handler: Operation.WithHandler<typeof FinanceOperation.GetPortfolioSummary> =
  FinanceOperation.GetPortfolioSummary.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ portfolio: portfolioRef }) {
        const portfolio = yield* Database.load(portfolioRef);
        const feed = yield* Database.load(portfolio.feed);
        const baseCurrency = portfolio.baseCurrency ?? 'USD';
        const positions = Ledger.holdings(yield* Ledger.lotsOf(portfolio), baseCurrency);
        const transactions = yield* Ledger.items(feed, Finance.Transaction);
        const nav = Analytics.navWalk(
          (yield* Ledger.items(feed, Finance.Valuation)).map((valuation) => ({
            date: valuation.date,
            account: valuation.account ? Ledger.targetId(valuation.account) : '',
            total: valuation.total,
          })),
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
            ...(costBasis !== undefined ? { costBasis } : {}),
            ...(unrealizedPnl !== undefined ? { unrealizedPnl } : {}),
          })),
          allocation: Analytics.composition(
            positions,
            (holding) => holding.currency,
            (holding) => holding.baseValue,
          ),
          transactions: transactions.length,
          ...(latest ? { valuedAt: latest.date } : {}),
        };
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
