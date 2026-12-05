//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Operation from '@dxos/compute/Operation';
import { Blob, Database } from '@dxos/echo';
import { ContentBlock } from '@dxos/types';

import { FileOperation } from '#types';

const BASE64_CHUNK_SIZE = 0x8000;

/**
 * Bytes a read inlines. A model is shown a file's bytes, never a link — a `blob:` or signed storage URL is one it
 * cannot follow — so a file past this is described instead.
 */
export const MAX_READ_BYTES = 10 * 1024 * 1024;

// `String.fromCharCode(...bytes)` blows the call stack / argument limit for large arrays, so the
// bytes are base64-encoded in chunks. `Buffer` isn't available in browser bundles.
const bytesToBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK_SIZE));
  }
  return btoa(binary);
};

const handler: Operation.WithHandler<typeof FileOperation.Read> = FileOperation.Read.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ file }) {
      const obj = yield* Database.load(file);
      const blob = yield* Database.load(obj.data);
      const type = blob.type ?? 'application/octet-stream';
      if (blob.size > MAX_READ_BYTES) {
        return ContentBlock.ContentBlockResult.make({
          content: [
            ContentBlock.Text.make({
              text: `The file "${obj.name ?? obj.id}" is ${blob.size} bytes, over the ${MAX_READ_BYTES}-byte limit on what can be read, so its content is not included.`,
            }),
          ],
        });
      }

      const url = Option.getOrUndefined(yield* Blob.url(blob));
      return ContentBlock.ContentBlockResult.make({
        content: [
          ContentBlock.File.make({
            url: url?.startsWith('data:') ? url : `data:${type};base64,${bytesToBase64(yield* Blob.read(blob))}`,
            name: obj.name,
            mediaType: type,
          }),
        ],
      });
    }),
  ),
);

export default handler;
