//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { Type } from '@dxos/echo';
import * as SpaceCapabilities from '@dxos/plugin-space/SpaceCapabilities';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { File } from '@dxos/types';

import { FileCapabilities, FileOperation } from '#types';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(SpaceCapabilities.CreateObjectEntry, {
      id: Type.getTypename(File.File),
      inputSchema: FileCapabilities.FileAction.UploadFilesSchema,
      createObject: ({ files }: FileCapabilities.FileAction.UploadFilesForm, options) =>
        Effect.gen(function* () {
          const add = (file: globalThis.File) =>
            Effect.gen(function* () {
              const { object } = yield* Operation.invoke(FileOperation.Create, { file, db: options.db });
              return yield* Operation.invoke(
                SpaceOperation.AddObject,
                { object, target: options.target },
                { spaceId: options.db.spaceId },
              );
            });

          // In drop order, so the files land in the target as the user picked them; the dialog opens the first.
          const [head, ...tail] = files;
          const first = yield* add(head);
          yield* Effect.forEach(tail, add, { discard: true });
          return first;
        }),
    });
  }),
);
