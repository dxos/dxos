//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';

import { DevShellOperation } from '#types';

const handler: Operation.WithHandler<typeof DevShellOperation.Bash> = DevShellOperation.Bash.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ script, cwd, timeout }) {
      // A missing host means no machine runs commands here, which no retry can fix; the failure has to
      // reach the developer rather than read as an empty command output.
      const host = yield* MachineService.host;
      const result = yield* host.exec({ command: script, cwd, timeout });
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
