//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database, Entity } from '@dxos/echo';
import { Doc, applyEdits } from '@dxos/echo-doc';

import { Script } from '#types';

import { Update } from './definitions.ts';
import { FunctionError } from './errors.ts';

export default Update.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ function: fn, name, description, edits }) {
      const script = yield* Database.load(fn);
      if (!Script.isScript(script)) {
        return yield* Effect.fail(new FunctionError({ message: 'Function is not a script.' }));
      }

      if (name !== undefined || description !== undefined) {
        Entity.update(script, (script) => {
          if (name !== undefined) {
            script.name = name;
          }
          if (description !== undefined) {
            script.description = description;
          }
        });
      }

      if (edits && edits.length > 0) {
        const text = yield* Script.loadText(script);
        applyEdits(Doc.createAccessor(text, ['content']), edits);
        Script.setChanged(script, true);
      }

      return { function: Entity.getURI(script) };
    }),
  ),
);
