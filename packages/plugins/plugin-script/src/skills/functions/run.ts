//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { Script } from '#types';

import { RunScript } from './definitions.ts';
import { FunctionError } from './errors.ts';

export default RunScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script: ref, input }) {
      const script = yield* Database.load(ref);
      if (!Script.isScript(script)) {
        return yield* Effect.fail(new FunctionError({ message: 'The operation is not a script.' }));
      }
      return yield* Operation.invoke(script, input, { spaceId: yield* Database.spaceId });
    }),
  ),
);
