//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as CompanyOperation from '@dxos/plugin-finance/CompanyOperation';
import * as FinanceOperation from '@dxos/plugin-finance/FinanceOperation';

/** Handlers for the finance operations SEC EDGAR answers; provided to the Composer operation registry. */
export const EdgarOperationHandlerSet = OperationHandlerSet.lazy([
  FinanceOperation.GetInstrumentFundamentals.pipe(
    Operation.lazyHandler(() => import('./get-instrument-fundamentals.ts')),
  ),
  CompanyOperation.GetCompanyFinancials.pipe(Operation.lazyHandler(() => import('./get-company-financials.ts'))),
]);
