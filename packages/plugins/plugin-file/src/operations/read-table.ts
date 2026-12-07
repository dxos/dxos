//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { FileOperation } from '#types';

import { loadContent } from '../readers/content.ts';
import { TableReadError, readTable } from '../readers/table.ts';

const handler: Operation.WithHandler<typeof FileOperation.ReadTable> = FileOperation.ReadTable.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ file, entry, sheet }) {
      const content = yield* loadContent(file, entry);
      if (content.kind !== 'table') {
        return yield* Effect.fail(
          new TableReadError({
            context: { name: content.name, kind: content.kind },
            message: `"${content.name}" is not a spreadsheet (${content.kind}); read it with file.read.`,
          }),
        );
      }
      return yield* readTable({ bytes: yield* content.bytes, name: content.name, sheet });
    }),
  ),
);

export default handler;
