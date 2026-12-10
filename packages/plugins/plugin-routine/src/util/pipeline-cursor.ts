//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import type * as Routine from '@dxos/compute/Routine';
import { Database, Obj, Ref } from '@dxos/echo';
import { Cursor } from '@dxos/link';

/**
 * A pipeline routine's position Cursor, made the first time it is asked for, and bound as the `cursor` input of every
 * trigger the routine has, which is how the script receives it. Undefined for a routine that is not a pipeline, or one
 * with no feed trigger to say which feed the Cursor reads.
 */
export const ensurePipelineCursor = Effect.fnUntraced(function* (routine: Routine.Routine) {
  if (routine.pipeline !== true) {
    return undefined;
  }
  const triggers = yield* Effect.forEach(routine.triggers, (ref) => Database.load(ref));
  let cursor = routine.cursor ? yield* Database.load(routine.cursor) : undefined;
  if (!cursor) {
    const source = triggers
      .flatMap((trigger) => (trigger.spec?.kind === 'feed' && trigger.spec.feed ? [trigger.spec.feed] : []))
      .at(0);
    if (!source) {
      return undefined;
    }
    const created = yield* Database.add(Cursor.makeFeed({ source, target: Ref.make(routine) }));
    Obj.update(routine, (routine) => {
      routine.cursor = Ref.make(created);
    });
    cursor = created;
  }

  const ref = Ref.make(cursor);
  for (const trigger of triggers) {
    const bound = trigger.input?.cursor;
    if (!Ref.isRef(bound) || bound.uri !== ref.uri) {
      Obj.update(trigger, (trigger) => {
        trigger.input = { ...trigger.input, cursor: ref };
      });
    }
  }
  yield* Database.flush();
  return cursor;
});
