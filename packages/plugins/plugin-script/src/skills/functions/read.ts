//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { Script } from '#types';

import { Read } from './definitions.ts';
import { FunctionError } from './errors.ts';

export default Read.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ function: fn }) {
      const script = yield* Database.load(fn);
      if (!Script.isScript(script)) {
        return yield* Effect.fail(new FunctionError({ message: 'Function is not a script.' }));
      }
      const text = yield* Script.loadText(script);
      return { name: script.name, source: text.content, description: script.description };
    }),
  ),
);
