//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { EthereumOperation } from '#types';

/** Combined handler set for all Ethereum operations; provided to the Composer operation registry. */
export const EthereumOperationHandlerSet = OperationHandlerSet.lazy([
  EthereumOperation.AddAccount.pipe(Operation.lazyHandler(() => import('./add-account.ts'))),
  EthereumOperation.SyncAccounts.pipe(Operation.lazyHandler(() => import('./sync-accounts.ts'))),
]);
