//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { BitcoinOperation } from '#types';

/** Combined handler set for all Bitcoin operations; provided to the Composer operation registry. */
export const BitcoinOperationHandlerSet = OperationHandlerSet.lazy([
  BitcoinOperation.AddAccount.pipe(Operation.lazyHandler(() => import('./add-account.ts'))),
  BitcoinOperation.SyncAccounts.pipe(Operation.lazyHandler(() => import('./sync-accounts.ts'))),
]);
