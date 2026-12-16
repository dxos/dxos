//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import { Filter, type Obj, Query } from '@dxos/echo';
import { EID } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

/**
 * Resolves an absolute object URI (`echo://<space>/<object>`) to the object in a space this client has.
 * An object that has not replicated here yet resolves to none.
 */
export const resolveUri = Effect.fnUntraced(function* (uri: string) {
  const client = yield* Capability.get(ClientCapabilities.Client);
  const eid = EID.tryParse(uri);
  const spaceId = eid && EID.getSpaceId(eid);
  const objectId = eid && EID.getEntityId(eid);
  const space = spaceId && client.spaces.get(spaceId);
  if (!objectId || !space) {
    return undefined;
  }
  const object: Obj.Unknown | undefined = yield* Effect.promise(() =>
    space.db.query(Query.select(Filter.id(objectId))).firstOrUndefined(),
  );
  return object;
});
