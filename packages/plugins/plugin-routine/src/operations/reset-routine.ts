//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Database } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { Source } from '@dxos/pipeline';

import { RoutineOperation } from '#types';

const handler: Operation.WithHandler<typeof RoutineOperation.ResetRoutine> = RoutineOperation.ResetRoutine.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ routine }) {
      const routineObj = yield* Database.load(routine);
      // MVP enforces at most one trigger, so it alone holds the routine's position.
      invariant(routineObj.triggers[0], 'Routine has no trigger to reset.');
      const trigger = yield* Database.load(routineObj.triggers[0]);

      // The script's own position first, flushed: EDGE replays a remote trigger as soon as it is rewound, and a script
      // that reads through `Source.feed` starts from its own position, which the trigger's cursor does not move.
      if (trigger.spec?.kind === 'feed' && trigger.spec.feed) {
        yield* Source.reset(yield* Database.load(trigger.spec.feed));
      }

      // The manager rewinds the cursor where it is kept: on EDGE for a remote trigger, on the trigger for a local one.
      const manager = yield* Trigger.ManagerService;
      yield* manager.resetTrigger({ trigger });
    }),
  ),
);

export default handler;
