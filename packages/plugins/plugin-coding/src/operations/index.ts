//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { CodingOperation } from '#types';

/** Handlers of the plugin's operations. */
export const CodingOperationHandlerSet = OperationHandlerSet.lazy([
  CodingOperation.ReadRepositorySkill.pipe(Operation.lazyHandler(() => import('./read-repository-skill.ts'))),
]);
