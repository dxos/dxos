//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { FileOperation } from '#types';

import { ArchiveReadError, listEntries } from '../readers/archive.ts';
import { loadContent } from '../readers/content.ts';

const handler: Operation.WithHandler<typeof FileOperation.ListEntries> = FileOperation.ListEntries.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ file }) {
      const content = yield* loadContent(file);
      if (content.kind !== 'archive') {
        return yield* Effect.fail(
          new ArchiveReadError({
            context: { name: content.name, kind: content.kind },
            message: `"${content.name}" is not a zip archive (${content.kind}); read it with file.read.`,
          }),
        );
      }
      return { entries: yield* listEntries(yield* content.bytes) };
    }),
  ),
);

export default handler;
