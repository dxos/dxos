//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Mount, RowId } from '@dxos/echo-orm';
import { type SpaceId } from '@dxos/keys';

/**
 * Finds the ids of the rows that addresses name, by address, with no request to a source: `db.query` reads many rows
 * by id in one request, and has no query by address.
 */
export const makeAddressResolver =
  (mounts: readonly Mount.Mount[], spaceId: SpaceId) =>
  (addresses: readonly string[]): Effect.Effect<ReadonlyMap<string, string>> =>
    Effect.forEach(addresses, (address) => {
      const row = RowId.decodeAddress(mounts, spaceId, address);
      return row
        ? Effect.map(RowId.encode(row.mount, row.mapping, row.key), (id): [string, string][] => [[address, id]])
        : Effect.succeed([]);
    }).pipe(Effect.map((entries) => new Map(entries.flat())));
