//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Database } from '@dxos/echo';

import { RoutineOperation } from '#types';

const handler: Operation.WithHandler<typeof RoutineOperation.ResetRoutine> = RoutineOperation.ResetRoutine.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ routine }) {
      const routineObj = yield* Database.load(routine);
      const trigger = routineObj.triggers[0] ? yield* Database.load(routineObj.triggers[0]) : undefined;
      if (trigger?.spec?.kind !== 'feed') {
        return;
      }
      // The manager routes by the trigger's `remote` flag, as it does a run: a reset of the trigger's own cursor would
      // not reach the EDGE dispatcher, which keeps its own.
      const manager = yield* Trigger.ManagerService;
      yield* manager.resetTrigger({ trigger }).pipe(Effect.orDie);
    }),
  ),
);

export default handler;
