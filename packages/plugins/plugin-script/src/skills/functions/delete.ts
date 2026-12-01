//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { Script } from '#types';

import { Delete } from './definitions.ts';

export default Delete.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ function: fn }) {
      const { db } = yield* Database.Service;
      const loaded = yield* Database.load(fn);
      const text = Script.isScript(loaded) ? Script.textRef(loaded) : undefined;
      if (text) {
        db.remove(yield* Database.load(text));
      }
      db.remove(loaded);
    }),
  ),
);
