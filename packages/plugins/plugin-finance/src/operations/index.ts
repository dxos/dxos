//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { FinanceOperation } from '#types';

/** Handlers for every finance operation; provided to the Composer operation registry. */
export const FinanceOperationHandlerSet = OperationHandlerSet.lazy([
  FinanceOperation.MaterializeInstrument.pipe(Operation.lazyHandler(() => import('./materialize-instrument.ts'))),
  FinanceOperation.GetInstrumentFundamentals.pipe(
    Operation.lazyHandler(() => import('./get-instrument-fundamentals.ts')),
  ),
  FinanceOperation.AddTransactions.pipe(Operation.lazyHandler(() => import('./add-transactions.ts'))),
  FinanceOperation.ImportStatement.pipe(Operation.lazyHandler(() => import('./import-statement.ts'))),
  FinanceOperation.GetPortfolioSummary.pipe(Operation.lazyHandler(() => import('./get-portfolio-summary.ts'))),
]);
