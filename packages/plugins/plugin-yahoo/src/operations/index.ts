//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as CompanyOperation from '@dxos/plugin-finance/CompanyOperation';

/** Handlers for the finance operations Yahoo Finance answers; provided to the Composer operation registry. */
export const YahooOperationHandlerSet = OperationHandlerSet.lazy([
  CompanyOperation.GetPriceHistory.pipe(Operation.lazyHandler(() => import('./get-price-history.ts'))),
]);
