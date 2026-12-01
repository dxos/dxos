//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Entity, Obj } from '@dxos/echo';

import { Script } from '#types';

import { WriteScript } from './definitions.ts';
import { FunctionError } from './errors.ts';

export default WriteScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script: ref, source, name }) {
      const script = yield* Database.load(ref);
      if (!Script.isScript(script)) {
        return yield* Effect.fail(new FunctionError({ message: 'The operation is not a script.' }));
      }
      const text = yield* Script.loadText(script);
      Obj.update(text, (text) => {
        text.content = source;
      });
      if (name !== undefined) {
        Entity.update(script, (script) => {
          script.name = name;
        });
      }
      Script.setChanged(script, true);
      return { script: Entity.getURI(script) };
    }),
  ),
);
