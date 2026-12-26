//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { Shell } from '#shell';
import { DevShellOperation } from '#types';

import { workspaceMachine } from './workspace-machine.ts';

const handler: Operation.WithHandler<typeof DevShellOperation.Edits> = DevShellOperation.Edits.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ edits, cwd }) {
      // A failed match is data, not an error: the model is expected to re-read the file and retry
      // with text that matches, which it cannot do if the tool call itself blows up.
      // Only the dev server's machine has the editor script, so the edits run there whatever the platform's host is.
      const host = yield* workspaceMachine;
      const result = yield* host.exec({ ...Shell.applyEditsRequest(edits), cwd });
      const verdict = Shell.parseApplyEditsResult(result);
      return { ...verdict, files: [...verdict.files] };
    }),
  ),
);

export default handler;
