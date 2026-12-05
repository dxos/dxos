//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { BaseError } from '@dxos/errors';

import { type FileOperation } from '#types';

import { contentKind } from './kind.ts';

export class ArchiveReadError extends BaseError.extend('ArchiveReadError', 'Could not read the archive.') {}

/** Uncompressed bytes unpacked for one entry; checked against the directory before inflating, so a zip bomb is refused. */
export const MAX_ENTRY_BYTES = 50 * 1024 * 1024;

type Listed = { readonly path: string; readonly size: number };

/**
 * Walks a zip archive's directory, unpacking only the entries `wanted` accepts. The reader is imported here so it loads
 * with the first archive opened, not with the app.
 */
const unzip = (
  bytes: Uint8Array,
  wanted: (entry: Listed) => boolean,
): Effect.Effect<{ listed: Listed[]; files: Record<string, Uint8Array> }, ArchiveReadError> =>
  Effect.tryPromise({
    try: async () => {
      const { unzipSync } = await import('fflate');
      const listed: Listed[] = [];
      const files = unzipSync(bytes, {
        filter: ({ name, originalSize }) => {
          if (name.endsWith('/')) {
            return false;
          }
          const entry = { path: name, size: originalSize };
          listed.push(entry);
          return wanted(entry);
        },
      });
      return { listed, files };
    },
    catch: (cause) => new ArchiveReadError({ cause }),
  });

/** The files in a zip archive, directories left out. */
export const listEntries = (bytes: Uint8Array): Effect.Effect<FileOperation.ArchiveEntry[], ArchiveReadError> =>
  unzip(bytes, () => false).pipe(
    Effect.map(({ listed }) => listed.map(({ path, size }) => ({ path, size, kind: contentKind(undefined, path) }))),
  );

/** Every file in a zip archive with its bytes, or none when they unpack to more than `maxBytes` together. */
export const readEntries = (
  bytes: Uint8Array,
  maxBytes: number,
): Effect.Effect<{ listed: FileOperation.ArchiveEntry[]; files?: Record<string, Uint8Array> }, ArchiveReadError> =>
  Effect.gen(function* () {
    const sizes = yield* unzip(bytes, () => false);
    const total = sizes.listed.reduce((sum, entry) => sum + entry.size, 0);
    const listed = sizes.listed.map(({ path, size }) => ({ path, size, kind: contentKind(undefined, path) }));
    if (total > maxBytes) {
      return { listed };
    }
    const { files } = yield* unzip(bytes, () => true);
    return { listed, files };
  });

/** One file's bytes out of a zip archive. */
export const readEntry = (bytes: Uint8Array, path: string): Effect.Effect<Uint8Array, ArchiveReadError> =>
  Effect.gen(function* () {
    const { listed, files } = yield* unzip(bytes, (entry) => entry.path === path && entry.size <= MAX_ENTRY_BYTES);
    const found = listed.find((entry) => entry.path === path);
    if (found === undefined) {
      return yield* Effect.fail(
        new ArchiveReadError({
          context: { path },
          message: `No entry "${path}" in the archive; it holds ${listed.map((entry) => `"${entry.path}"`).join(', ')}.`,
        }),
      );
    }
    const data = files[path];
    if (data === undefined) {
      return yield* Effect.fail(
        new ArchiveReadError({
          context: { path, size: found.size },
          message: `The entry "${path}" is ${found.size} bytes, over the ${MAX_ENTRY_BYTES}-byte limit on what is unpacked.`,
        }),
      );
    }
    return data;
  });
