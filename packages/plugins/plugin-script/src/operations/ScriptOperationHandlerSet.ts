//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as RoutineOperation from '@dxos/plugin-routine/RoutineOperation';

import { ScriptOperation } from '#types';

export const handlers = OperationHandlerSet.lazy([
  ScriptOperation.CreateScript.pipe(Operation.lazyHandler(() => import('./create-script.ts'))),
  // A routine whose action is a Script is published here, where Script is known.
  RoutineOperation.PublishRoutine.pipe(Operation.lazyHandler(() => import('./publish-routine.ts'))),
]);
