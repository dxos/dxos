//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { IbkrOperation } from '#types';

import { IbkrImportError } from '../errors.ts';
import { storeReport } from './portfolio.ts';

const handler: Operation.WithHandler<typeof IbkrOperation.ImportPortfolioReport> =
  IbkrOperation.ImportPortfolioReport.pipe(
    Operation.withHandler(
      Effect.fn(function* ({ portfolio: portfolioRef, xml }) {
        // Guard against non-Flex uploads before persisting; parsers tolerate missing sections but not garbage.
        if (!xml.includes('<FlexQueryResponse')) {
          return yield* Effect.fail(new IbkrImportError());
        }
        const portfolio = yield* Database.load(portfolioRef);
        return yield* storeReport(portfolio, xml);
      }),
    ),
    Operation.opaqueHandler,
  );

export default handler;
