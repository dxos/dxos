//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { scriptOperation } from '../../util/run.ts';
import { RunScript } from './definitions.ts';

export default RunScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script: ref, input }) {
      const script = yield* Database.load(ref);
      const spaceId = yield* Database.spaceId;
      return yield* Operation.invoke(scriptOperation(script), input, { spaceId });
    }),
  ),
);
