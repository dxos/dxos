//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Blob, Database } from '@dxos/echo';
// Imported so TypeScript can name this type in the emitted .d.ts (UploadFile → File).
// eslint-disable-next-line unused-imports/no-unused-imports
import { type File } from '@dxos/types';

import { SandboxOperation } from '#types';

import { sandboxMachine } from '../../services/sandbox-machine.ts';

export default SandboxOperation.UploadFile.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ sandbox, file, path }) {
      const loadedFile = yield* Database.load(file);
      const blob = yield* Database.load(loadedFile.data);

      const bytes = yield* Blob.read(blob);
      const { machine } = yield* sandboxMachine(sandbox).pipe(Effect.orDie);
      yield* machine.writeFile(path, bytes).pipe(Effect.orDie);

      return { path };
    }),
  ),
);
