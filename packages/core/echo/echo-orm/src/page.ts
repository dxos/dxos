//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Limits from './Limits.ts';
import type * as Mount from './Mount.ts';
import * as Row from './Row.ts';
import * as SourceAdapter from './SourceAdapter.ts';

/** The ECHO JSON of `rows`, up to the row and byte caps of one page; fails for a row the mapping cannot read. */
export const toObjects = (
  { mount, mounts = [], spaceId }: Pick<SourceAdapter.SourceQuery, 'mount' | 'mounts' | 'spaceId'>,
  mapping: Mount.TypeMapping,
  rows: readonly Row.SqlRow[],
): Effect.Effect<Row.EchoJson[], SourceAdapter.SourceError> =>
  Effect.gen(function* () {
    const encoder = new TextEncoder();
    const objects: Row.EchoJson[] = [];
    let bytes = 0;
    for (const row of rows.slice(0, Limits.MAX_PAGE_ROWS)) {
      // `Row` dies on a value the mapping cannot read, which is a fault of the source's data.
      const object = yield* Row.toEchoJson(mount, mapping, row, { mounts, spaceId }).pipe(
        Effect.mapError((cause) => toSourceError(mount, cause)),
        Effect.catchDefect((cause) => Effect.fail(toSourceError(mount, cause))),
      );
      bytes += encoder.encode(JSON.stringify(object)).length;
      // The first row always goes out, so that a walk by position advances.
      if (bytes > Limits.MAX_PAGE_BYTES && objects.length > 0) {
        break;
      }
      objects.push(object);
    }
    return objects;
  });

/** `cause` as the failure of the source of `mount`. */
export const toSourceError = (mount: Mount.Mount, cause: unknown): SourceAdapter.SourceError =>
  new SourceAdapter.SourceError({
    mount: mount.name,
    message: cause instanceof Error ? cause.message : String(cause),
    cause,
  });
