//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Feed, Filter, Obj, type Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import { Ibkr } from '#types';

import { parseCash, parsePositions, parseTrades } from '../services/index.ts';
import { materializeReport } from './materialize.ts';

/** The portfolio a ref names; without one, the space's first Interactive Brokers portfolio, if any. */
export const resolvePortfolio = Effect.fn('resolvePortfolio')(function* (ref: Ref.Ref<Finance.Portfolio> | undefined) {
  if (ref) {
    return yield* Database.load(ref);
  }
  const portfolios = yield* Database.query(Filter.type(Finance.Portfolio)).run;
  return portfolios.find(Ibkr.isPortfolio);
});

/** The most recent report in a portfolio's own feed, or undefined before the first sync or import. */
export const latestReport = Effect.fn('latestReport')(function* (portfolio: Finance.Portfolio) {
  const feed = yield* Database.load(portfolio.feed);
  const reports = yield* Feed.query(feed, Filter.type(Ibkr.Report)).run;
  // ISO timestamps sort lexicographically; take the newest.
  const [latest] = [...reports].sort((left, right) => right.fetchedAt.localeCompare(left.fetchedAt));
  return latest;
});

/**
 * Appends a report to the portfolio's own feed and materializes it into the portfolio's accounts, lots, transactions
 * and valuations. Shared by sync and import so both leave the portfolio in the same state.
 */
export const storeReport = Effect.fn('storeReport')(
  function* (portfolio: Finance.Portfolio, xml: string) {
    // Stamped at store time so reads select the newest snapshot whichever way it arrived.
    const fetchedAt = new Date().toISOString();
    const report = Obj.make(Ibkr.Report, { xml, fetchedAt });
    const feed = yield* Database.load(portfolio.feed);
    yield* Feed.append(feed, [report]);
    const materialized = yield* materializeReport(portfolio, report);
    return {
      fetchedAt,
      positions: parsePositions(xml).length,
      trades: parseTrades(xml).length,
      cash: parseCash(xml).length,
      materialized,
    };
  },
  Effect.provideService(Database.Origin, 'system'),
);
