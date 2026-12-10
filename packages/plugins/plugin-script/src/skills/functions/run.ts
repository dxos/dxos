//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN } from '@dxos/echo';

import { runOnce } from '../../runtime/run-once.ts';
import { RunScript } from './definitions.ts';

export default RunScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script, input }) {
      const spaceId = yield* Database.spaceId;
      const { name } = yield* Database.load(script);
      const operation = Operation.makeScript({
        meta: { key: DXN.make('org.dxos.operation.script.run'), ...(name !== undefined ? { name } : {}) },
        source: Operation.scriptRef(script),
      });
      // The stages stay out of the answer: RunScript's caller reads a script's output, and only a pipeline's test reads its stages.
      const { stages: _, ...result } = yield* runOnce(operation, input, { spaceId });
      return result;
    }),
  ),
);
