//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import * as Wire from '@dxos/plugin-routine/Wire';

import { DeployPipeline } from './definitions.ts';

const handler: Operation.WithHandler<typeof DeployPipeline> = DeployPipeline.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ routine: routineRef, enabled = true }) {
      const routine = yield* Database.load(routineRef);
      if (routine.pipeline !== true) {
        return yield* Effect.die(new Error('This routine is not a pipeline.'));
      }
      if (routine.triggers.length === 0) {
        return yield* Effect.die(new Error('This pipeline has no trigger to deploy.'));
      }
      const triggers = yield* Effect.forEach(routine.triggers, (ref) => Database.load(ref));
      // A trigger an earlier deploy left on a published function goes back to the Script, which EDGE reads on every run.
      if (enabled && routine.spec) {
        Wire.wireTriggers(routine);
      }
      // Before the triggers switch on, so their first run already reads from the routine's Cursor.
      yield* Wire.ensurePipelineCursor(routine);
      for (const trigger of triggers) {
        Obj.update(trigger, (trigger) => {
          trigger.enabled = enabled;
        });
      }
      return { deployed: enabled };
    }),
  ),
);

export default handler;
