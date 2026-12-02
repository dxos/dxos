//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { IbkrOperation } from '#types';

import { parseTrades } from '../services/index.ts';
import { latestReport, resolvePortfolio } from './portfolio.ts';

const lastWeekCutoff = (): string => {
  const date = new Date();
  date.setDate(date.getDate() - 7);
  // IBKR tradeDate/dateTime fields start with YYYYMMDD; lexicographic comparison is correct.
  return date.toISOString().slice(0, 10).replace(/-/g, '');
};

const handler: Operation.WithHandler<typeof IbkrOperation.GetTrades> = IbkrOperation.GetTrades.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef }) {
      const portfolio = yield* resolvePortfolio(portfolioRef);
      const report = portfolio ? yield* latestReport(portfolio) : undefined;
      const xml = report?.xml;
      const cutoff = lastWeekCutoff();
      return {
        fetchedAt: report?.fetchedAt,
        trades: xml ? parseTrades(xml).filter((trade) => trade.date >= cutoff) : [],
      };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
