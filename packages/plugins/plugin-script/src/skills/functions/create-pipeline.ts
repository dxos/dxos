//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { Database, Obj } from '@dxos/echo';
import * as Wire from '@dxos/plugin-routine/Wire';

import { CreatePipeline } from './definitions.ts';
import { resolveFeed } from './feed.ts';

export default CreatePipeline.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ name, source: sourceRef, description }) {
      const feed = yield* resolveFeed(yield* Database.load(sourceRef));
      const script = yield* Database.add(Script.make({ name }));
      // Disabled: a pipeline is a draft until the user deploys it, so nothing runs a script no one has tested. Its feed
      // trigger keeps a cursor, so the pipeline knows how far it has read and can be reset to the start.
      const routine = yield* Database.add(Wire.makePipelineRoutine({ name, description, script, feed }));
      yield* Wire.ensurePipelineCursor(routine);
      return { routine: Obj.getURI(routine), script: Obj.getURI(script) };
    }),
  ),
);
