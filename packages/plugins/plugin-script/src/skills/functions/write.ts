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
import { FunctionError } from './errors.ts';

export type SourceEdit = { readonly oldText: string; readonly newText: string };

/**
 * Applies `edits` to `source` in order. Each passage must occur exactly once, so an edit never lands somewhere the
 * agent did not mean; the failure names the edit, so the agent can fix that one rather than rewrite the script.
 */
export const applyEdits = (source: string, edits: readonly SourceEdit[]): Effect.Effect<string, FunctionError> =>
  Effect.gen(function* () {
    let result = source;
    for (const [index, { oldText, newText }] of edits.entries()) {
      const at = oldText.length === 0 ? -1 : result.indexOf(oldText);
      if (at === -1) {
        return yield* Effect.fail(
          new FunctionError({ message: `Edit ${index + 1}: its oldText does not occur in the script.` }),
        );
      }
      if (result.indexOf(oldText, at + 1) !== -1) {
        return yield* Effect.fail(
          new FunctionError({
            message: `Edit ${index + 1}: its oldText occurs more than once; include more of the surrounding text.`,
          }),
        );
      }
      result = result.slice(0, at) + newText + result.slice(at + oldText.length);
    }
    return result;
  });

export default WriteScript.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script: ref, source, edits, name }) {
      if ((source === undefined) === (edits === undefined)) {
        return yield* Effect.fail(
          new FunctionError({ message: 'Give either `source` or `edits`, not both or neither.' }),
        );
      }
      if (ref === undefined) {
        if (source === undefined) {
          return yield* Effect.fail(new FunctionError({ message: 'A new script needs its whole `source`.' }));
        }
        // Filed where the app files a new script, so the user finds it in the navigator.
        const created = Script.make({ name, source });
        yield* ContainerModel.add({ object: created, target: yield* DefaultParent.resolve(created) });
        const advice = adviseScript(source);
        return { script: Obj.getURI(created), ...(advice ? { advice } : {}) };
      }
      const script = yield* Database.load(ref);
      const text = yield* Database.load(script.source);
      const content = source ?? (yield* applyEdits(text.content, edits ?? []));
      Obj.update(text, (text) => {
        text.content = content;
      });
      Obj.update(script, (script) => {
        if (name !== undefined) {
          script.name = name;
        }
        script.changed = true;
      });
      const advice = adviseScript(content);
      return { script: Obj.getURI(script), ...(advice ? { advice } : {}) };
    }),
  ),
);
