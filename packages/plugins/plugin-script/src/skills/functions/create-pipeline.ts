//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Obj, Ref } from '@dxos/echo';
import * as Wire from '@dxos/plugin-routine/Wire';

import { CreatePipeline } from './definitions.ts';
import { resolveFeed } from './feed.ts';

export default CreatePipeline.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ name, source: sourceRef, description }) {
      const feed = yield* resolveFeed(yield* Database.load(sourceRef));
      const script = yield* Database.add(Script.make({ name }));
      // Disabled: a pipeline is a draft until the user deploys it, so nothing runs a script no one has tested.
      const trigger = Trigger.make({
        runnable: Ref.make(script),
        // A feed trigger keeps a cursor, so the pipeline knows how far it has read and can be reset to the start.
        spec: Trigger.specFeed(feed, { batchSize: Trigger.MAX_FEED_BATCH_SIZE }),
        enabled: false,
      });
      const routine = yield* Database.add(
        Routine.make({
          name,
          description,
          pipeline: true,
          spec: { kind: 'runnable', runnable: Ref.make(script) },
          triggers: [Ref.make(trigger)],
        }),
      );
      yield* Wire.ensurePipelineCursor(routine);
      return { routine: Obj.getURI(routine), script: Obj.getURI(script) };
    }),
  ),
);
