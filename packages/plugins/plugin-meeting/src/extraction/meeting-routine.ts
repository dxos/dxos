//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Routine from '@dxos/compute/Routine';
import { Database, Filter, Obj, Query } from '@dxos/echo';
import * as Wire from '@dxos/plugin-routine/Wire';

/** The foreign key that names a meeting's one routine of a kind: the kind's source, and the meeting's object id. */
export type RoutineKey = { readonly source: string; readonly id: string };

/** The routines under `key`, the one in use (the oldest) first. */
const findAll = Effect.fnUntraced(function* (key: RoutineKey) {
  const routines = yield* Database.query(Query.select(Filter.foreignKeys(Routine.Routine, [key]))).run;
  return routines.sort((left, right) => left.id.localeCompare(right.id));
});

/** The routine under `key`, the oldest if more than one was made. */
export const find = Effect.fnUntraced(function* (key: RoutineKey) {
  return (yield* findAll(key)).at(0);
});

/**
 * The routine under `key`, made in the space the first time it is asked for. Two devices that make one at once each
 * keep the oldest and turn off the triggers of the rest, so every transcript line is handled once.
 */
export const ensure = Effect.fnUntraced(function* <E, R>(key: RoutineKey, make: Effect.Effect<Routine.Routine, E, R>) {
  const [existing, ...duplicates] = yield* findAll(key);
  if (existing) {
    for (const duplicate of duplicates) {
      for (const trigger of yield* Effect.forEach(duplicate.triggers, (ref) => Database.load(ref))) {
        if (trigger.enabled) {
          Obj.update(trigger, (trigger) => {
            trigger.enabled = false;
          });
        }
      }
    }
    if (duplicates.length > 0) {
      yield* Database.flush();
    }
    return { routine: existing, created: false };
  }

  const routine = yield* Database.add(yield* make);
  // A pipeline reads past its own Cursor, which only exists once the routine is saved.
  yield* Wire.ensurePipelineCursor(routine);
  return { routine, created: true };
});
