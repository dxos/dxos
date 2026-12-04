//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, DXN } from '@dxos/echo';

import { RunScript } from './definitions.ts';

export default RunScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script, input }) {
      const spaceId = yield* Database.spaceId;
      const operation = Operation.makeScript({
        meta: { key: DXN.make('org.dxos.operation.script.run') },
        source: Operation.scriptRef(script),
      });
      return yield* Operation.invoke(operation, input, { spaceId });
    }),
  ),
);
