//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { IbkrOperation } from '#types';

import { materializeReport } from './materialize.ts';
import { latestReport } from './portfolio.ts';

const handler: Operation.WithHandler<typeof IbkrOperation.MaterializeReport> = IbkrOperation.MaterializeReport.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef, report: reportRef }) {
      const portfolio = yield* Database.load(portfolioRef);
      const report = reportRef ? yield* Database.load(reportRef) : yield* latestReport(portfolio);
      if (!report) {
        return { accounts: 0, lots: 0, removedLots: 0, transactions: 0, valuations: 0 };
      }
      return yield* materializeReport(portfolio, report).pipe(Effect.provideService(Database.Origin, 'system'));
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
