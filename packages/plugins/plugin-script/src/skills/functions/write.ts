//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as ContainerModel from '@dxos/app-toolkit/ContainerModel';
import * as DefaultParent from '@dxos/app-toolkit/DefaultParent';
import * as Operation from '@dxos/compute/Operation';
import * as Script from '@dxos/compute/Script';
import { Database, Obj } from '@dxos/echo';

import { adviseScript } from './advice.ts';
import { WriteScript } from './definitions.ts';

export default WriteScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script: ref, source, name }) {
      if (ref === undefined) {
        // Filed where the app files a new script, so the user finds it in the navigator.
        const created = Script.make({ name, source });
        yield* ContainerModel.add({ object: created, target: yield* DefaultParent.resolve(created) });
        const advice = adviseScript(source);
        return { script: Obj.getURI(created), ...(advice ? { advice } : {}) };
      }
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
      const advice = adviseScript(source);
      return { script: Obj.getURI(script), ...(advice ? { advice } : {}) };
    }),
  ),
);
