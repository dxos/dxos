//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Database } from '@dxos/echo';
import { Source } from '@dxos/pipeline';

import { RoutineOperation } from '#types';

import { ensurePipelineCursor } from '../util/index.ts';

const handler: Operation.WithHandler<typeof RoutineOperation.ResetRoutine> = RoutineOperation.ResetRoutine.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ routine }) {
      const routineObj = yield* Database.load(routine);
      const triggers = yield* Effect.forEach(routineObj.triggers, (ref) => Database.load(ref));
      const resettable = triggers.filter((trigger) => trigger.spec?.kind === 'feed');
      if (resettable.length === 0) {
        return yield* Effect.die(new Error('Routine has no trigger that keeps a cursor to reset.'));
      }

      // The routine's own position first, flushed: EDGE replays a remote trigger as soon as it is rewound, and the
      // script reads from this Cursor, which no trigger's cursor moves. Only this routine's: other pipelines over the
      // same feed keep theirs.
      const cursor = yield* ensurePipelineCursor(routineObj);
      if (cursor) {
        yield* Source.reset(cursor);
      }

      // The manager rewinds each cursor where it is kept: on EDGE for a remote trigger, on the trigger for a local one.
      const manager = yield* Trigger.ManagerService;
      yield* Effect.forEach(resettable, (trigger) => manager.resetTrigger({ trigger }), { discard: true });
    }),
  ),
);

export default handler;
