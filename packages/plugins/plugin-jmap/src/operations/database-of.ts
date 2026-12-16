//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as ConnectorSync from '@dxos/app-toolkit/ConnectorSync';
import { type Database, Obj, type Ref } from '@dxos/echo';

/**
 * The database the object a ref names lives in, loading the ref when its target is not live — a ref
 * decoded from an EDGE invocation's input carries only a resolver, so `ref.target` alone is undefined.
 */
export const databaseOf = (
  ref: Ref.Ref<Obj.Unknown>,
): Effect.Effect<Database.Database, ConnectorSync.DatabaseMissingError> =>
  Effect.gen(function* () {
    const target = ref.target ?? (yield* Effect.promise(() => ref.tryLoad()));
    const db = target ? Obj.getDatabase(target) : undefined;
    if (!db) {
      return yield* Effect.fail(new ConnectorSync.DatabaseMissingError());
    }
    return db;
  });
