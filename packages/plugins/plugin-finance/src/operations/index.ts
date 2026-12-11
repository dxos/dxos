//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { CompanyOperation, FinanceOperation } from '#types';

/** Handlers for the finance operations this plugin implements; a data plugin (plugin-edgar) handles the rest. */
export const FinanceOperationHandlerSet = OperationHandlerSet.lazy([
  FinanceOperation.MaterializeInstrument.pipe(Operation.lazyHandler(() => import('./materialize-instrument.ts'))),
  FinanceOperation.AddTransactions.pipe(Operation.lazyHandler(() => import('./add-transactions.ts'))),
  FinanceOperation.ImportStatement.pipe(Operation.lazyHandler(() => import('./import-statement.ts'))),
  FinanceOperation.GetPortfolioSummary.pipe(Operation.lazyHandler(() => import('./get-portfolio-summary.ts'))),
  FinanceOperation.RefreshPriceHistory.pipe(Operation.lazyHandler(() => import('./refresh-price-history.ts'))),
  CompanyOperation.GetPriceHistory.pipe(Operation.lazyHandler(() => import('./get-price-history.ts'))),
  FinanceOperation.MoveAccount.pipe(Operation.lazyHandler(() => import('./move-account.ts'))),
  FinanceOperation.RemoveOrphanedRows.pipe(Operation.lazyHandler(() => import('./remove-orphaned-rows.ts'))),
  FinanceOperation.MergePortfolio.pipe(Operation.lazyHandler(() => import('./merge-portfolio.ts'))),
  FinanceOperation.MergeInstruments.pipe(Operation.lazyHandler(() => import('./merge-instruments.ts'))),
]);
