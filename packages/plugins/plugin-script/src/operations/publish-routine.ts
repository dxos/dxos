//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Ref } from '@dxos/echo';
import * as RoutineOperation from '@dxos/plugin-routine/RoutineOperation';

import { publishRoutine } from '../util/publish.ts';

const handler: Operation.WithHandler<typeof RoutineOperation.PublishRoutine> = RoutineOperation.PublishRoutine.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ routine }) {
      // Failed, not died: the caller (the UI's notice, an agent's DeployPipeline) reads why the deploy failed.
      const fn = yield* publishRoutine(yield* Database.load(routine));
      return { function: fn && Ref.make(fn) };
    }),
  ),
);

export default handler;
