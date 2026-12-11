//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schedule from 'effect/Schedule';

import * as Operation from '@dxos/compute/Operation';
import * as Trigger from '@dxos/compute/Trigger';
import { Database } from '@dxos/echo';
import { log } from '@dxos/log';
import { Source } from '@dxos/pipeline';

import { RoutineOperation } from '#types';

import { ensurePipelineCursor } from '../util/index.ts';

/** How long Reset waits for the space to reach EDGE before it rewinds a remote trigger anyway. */
const EDGE_SYNC_TIMEOUT = Duration.seconds(30);

/** Waits until EDGE holds every document of the space, so a remote trigger's replay reads the rewound Cursor. */
const awaitEdgeSync = Database.getSyncState().pipe(
  Effect.repeat({
    until: (state) => state.unsyncedDocumentCount === 0,
    schedule: Schedule.spaced(Duration.millis(250)),
  }),
  Effect.timeoutOption(EDGE_SYNC_TIMEOUT),
  Effect.tap((synced) =>
    Option.isNone(synced)
      ? Effect.sync(() =>
          log.warn('reset: the rewound Cursor did not reach EDGE in time; rewinding the triggers anyway'),
        )
      : Effect.void,
  ),
);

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
        // A flush only reaches local storage; a replay EDGE starts before the rewound Cursor reaches it reads nothing.
        if (resettable.some((trigger) => trigger.remote === true)) {
          yield* awaitEdgeSync;
        }
      }

      // The manager rewinds each cursor where it is kept: on EDGE for a remote trigger, on the trigger for a local one.
      const manager = yield* Trigger.ManagerService;
      yield* Effect.forEach(resettable, (trigger) => manager.resetTrigger({ trigger }), { discard: true });
    }),
  ),
);

export default handler;
