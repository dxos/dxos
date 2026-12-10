//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { Database, DXN, Obj, Ref } from '@dxos/echo';
import { Source } from '@dxos/pipeline';

import { runOnce } from '../../runtime/run-once.ts';
import { TestPipeline } from './definitions.ts';

export default TestPipeline.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ routine: routineRef, fromStart }) {
      const routine = yield* Database.load(routineRef);
      if (routine.pipeline !== true) {
        return yield* Effect.die(new Error('This routine is not a pipeline.'));
      }
      const runnable = Routine.runnableRef(routine);
      const script = runnable ? yield* Database.load(runnable) : undefined;
      if (!Obj.instanceOf(Script.Script, script)) {
        return yield* Effect.die(
          new Error('This pipeline is not backed by a Script, which is the only kind this tool can test.'),
        );
      }
      const [trigger] = routine.triggers;
      // The script's position on the feed, which `Source.feed` keeps, rewound so this test reads every item again.
      const spec = fromStart && trigger ? (yield* Database.load(trigger)).spec : undefined;
      if (spec?.kind === 'feed' && spec.feed) {
        yield* Source.reset(yield* Database.load(spec.feed));
      }
      const operation = Operation.makeScript({
        meta: { key: DXN.make('org.dxos.operation.script.run'), name: script.name },
        source: Operation.scriptRef(Ref.make(script)),
      });
      // Attributed to the pipeline's trigger, which is what its history is read by, so a test shows up there.
      return yield* runOnce(operation, undefined, {
        spaceId: yield* Database.spaceId,
        ...(trigger ? { tracing: { trigger } } : {}),
      });
    }),
  ),
);
