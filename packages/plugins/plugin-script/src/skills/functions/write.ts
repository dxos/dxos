//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';

import { WriteScript } from './definitions.ts';

export default WriteScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script: ref, source, name }) {
      const script = yield* Database.load(ref);
      const text = yield* Database.load(script.source);
      Obj.update(text, (text) => {
        text.content = source;
      });
      Obj.update(script, (script) => {
        if (name !== undefined) {
          script.name = name;
        }
        script.changed = true;
      });
      return { script: Obj.getURI(script) };
    }),
  ),
);
