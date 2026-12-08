//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import * as RoutineOperation from '@dxos/plugin-routine/RoutineOperation';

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
      // A remote trigger runs on EDGE, which invokes only a deployed function: publish the script first.
      const triggers = yield* Effect.forEach(routine.triggers, (ref) => Database.load(ref));
      if (enabled && triggers.some((trigger) => trigger.remote === true)) {
        yield* Operation.invoke(RoutineOperation.PublishRoutine, { routine: routineRef });
      }
      for (const ref of routine.triggers) {
        const trigger = yield* Database.load(ref);
        Obj.update(trigger, (trigger) => {
          trigger.enabled = enabled;
        });
      }
      return { deployed: enabled };
    }),
  ),
);

export default handler;
