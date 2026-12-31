//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Database, type Entity, Filter, Obj, Type } from '@dxos/echo';
import { RowId } from '@dxos/echo-orm';

import { type Assembled, type Key, firstKey } from './mapping.ts';

/**
 * The id of the object of a type that a key names: the `hash` id of a row in @dxos/echo-orm, with the typename and the
 * key's source in the places of the mount and the table. That is SHA-256 of `JSON.stringify([typename, source, id])`,
 * of which the first 16 bytes are the id.
 */
export const objectId = (typename: string, { source, id }: Key): Effect.Effect<Obj.ID> =>
  RowId.encode(
    { name: typename, source, tag: 0, types: [] },
    { typename, version: '', table: source, id: { kind: 'hash', columns: ['id'] }, writable: false, fields: [] },
    [id],
  );

/** The id of an assembled object, by its first key; one that has no key was written in the graph and gets any id. */
export const identify = (object: Assembled): Effect.Effect<Obj.ID> => {
  const key = firstKey(object);
  return key ? objectId(object.typename, key) : Effect.sync(() => Obj.ID.random());
};

/** The object of a type in a space that carries the key, whichever of its keys that is. */
export const lookup = (
  db: Database.Database,
  type: Type.AnyEntity,
  key: Key,
): Effect.Effect<Entity.Unknown | undefined> =>
  Effect.promise(() => db.query(Filter.foreignKeys(type, [key])).run()).pipe(Effect.map(([object]) => object));
