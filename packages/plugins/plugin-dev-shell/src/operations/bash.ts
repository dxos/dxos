//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { DevServerMachine } from '#shell';
import { DevShellOperation } from '#types';

/** The limit the tool documents when the model sets none. */
const DEFAULT_TIMEOUT = 60_000;

const handler: Operation.WithHandler<typeof DevShellOperation.Bash> = DevShellOperation.Bash.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script, cwd, timeout }) {
      // A missing dev server means no machine runs the script, which no retry can fix; the failure has to
      // reach the developer rather than read as an empty command output.
      const host = yield* DevServerMachine.get;
      const result = yield* host.exec({ command: script, cwd, timeout: timeout ?? DEFAULT_TIMEOUT });
      return {
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        success: result.success,
        signal: result.signal,
        timedOut: result.timedOut ?? false,
        truncated: result.truncated ?? false,
        cwd: result.cwd ?? cwd ?? '',
        durationMs: result.durationMs ?? 0,
      };
    }),
  ),
);

export default handler;
