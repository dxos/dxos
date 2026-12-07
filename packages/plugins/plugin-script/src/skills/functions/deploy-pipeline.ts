//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';

import { DeployPipeline } from './definitions.ts';

export default DeployPipeline.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ routine: routineRef, enabled = true }) {
      const routine = yield* Database.load(routineRef);
      if (routine.triggers.length === 0) {
        return yield* Effect.die(new Error('This pipeline has no trigger to deploy.'));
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
