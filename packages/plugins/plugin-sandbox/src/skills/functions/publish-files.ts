//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { SandboxOperation } from '#types';

import { sandboxMachine } from '../../services/sandbox-machine.ts';

export default SandboxOperation.PublishFiles.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ sandbox, path }) {
      const { machine } = yield* sandboxMachine(sandbox).pipe(Effect.orDie);
      if (!machine.publish) {
        return { url: '', error: 'this sandbox backend cannot publish files' };
      }

      // Reported in the output rather than raised: `Operation.make` has no error channel, and a reason the
      // model can read (EDGE backend, not a directory) is what it can act on.
      return yield* machine.publish(path).pipe(
        Effect.map((url) => ({ url })),
        Effect.catch((error) => Effect.succeed({ url: '', error: error.message })),
      );
    }),
  ),
);
