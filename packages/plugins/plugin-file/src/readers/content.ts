//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { Blob, Database, type Ref } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import { type File } from '@dxos/types';

import { readEntry } from './archive.ts';
import { type ContentKind, contentKind, mediaTypeOf } from './kind.ts';

/** Bytes a read loads. A model is shown a file's bytes, never a link it cannot follow, so a larger file is refused. */
export const MAX_READ_BYTES = 10 * 1024 * 1024;

export class FileTooLargeToReadError extends BaseError.extend('FileTooLargeToReadError') {
  constructor(name: string, size: number) {
    super({
      context: { name, size, limit: MAX_READ_BYTES },
      message: `"${name}" is ${size} bytes, over the ${MAX_READ_BYTES}-byte limit on what can be read.`,
    });
  }
}

/** A file's content, or one entry's out of the archive it is: its bytes, name, media type, and how it is read. */
export type Content = {
  readonly name: string;
  readonly mediaType: string;
  readonly kind: ContentKind;
  /** The bytes, read on demand: a PDF or an image a backend already serves as a `data:` URL is not read twice. */
  readonly bytes: Effect.Effect<Uint8Array, unknown, Database.Service>;
  /** The `data:` URL the backend already holds, if it serves one. */
  readonly dataUrl?: string;
};

/** Loads a file, or the entry `entry` names inside it when it is a zip archive. */
export const loadContent = Effect.fnUntraced(function* (file: Ref.Ref<File.File>, entry?: string) {
  const obj = yield* Database.load(file);
  const blob = yield* Database.load(obj.data);
  const name = obj.name ?? obj.id;
  if (blob.size > MAX_READ_BYTES) {
    return yield* Effect.fail(new FileTooLargeToReadError(name, blob.size));
  }
  const mediaType = blob.type ?? 'application/octet-stream';
  if (entry === undefined) {
    const url = Option.getOrUndefined(yield* Blob.url(blob));
    return {
      name,
      mediaType,
      kind: contentKind(mediaType, obj.name),
      bytes: Blob.read(blob),
      ...(url?.startsWith('data:') ? { dataUrl: url } : {}),
    } satisfies Content;
  }
  const bytes = yield* readEntry(yield* Blob.read(blob), entry);
  return {
    name: entry,
    mediaType: mediaTypeOf(entry),
    kind: contentKind(undefined, entry),
    bytes: Effect.succeed(bytes),
  } satisfies Content;
});
