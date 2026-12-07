//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Filter, Obj, Query, Ref } from '@dxos/echo';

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
        spec: Trigger.specSubscription(Query.select(Filter.everything()).from(feed)),
        enabled: false,
      });
      const routine = yield* Database.add(
        Routine.make({
          name,
          description,
          spec: { kind: 'runnable', runnable: Ref.make(script) },
          triggers: [Ref.make(trigger)],
        }),
      );
      return { routine: Obj.getURI(routine), script: Obj.getURI(script) };
    }),
  ),
);
