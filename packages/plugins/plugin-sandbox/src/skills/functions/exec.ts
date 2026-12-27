//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { SandboxOperation } from '#types';

import { mergeExecEnv } from '../../services/sandbox-env.ts';
import { sandboxMachine } from '../../services/sandbox-machine.ts';

/**
 * How long a command may run when the caller sets no limit. The service's own default is two
 * minutes, which an install or a deploy overruns; five fits those and bounds a hung command.
 */
const DEFAULT_EXEC_TIMEOUT = 5 * 60 * 1_000;

export default SandboxOperation.Exec.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ sandbox, command, cwd, env, timeout = DEFAULT_EXEC_TIMEOUT, background }) {
      const loaded = yield* Database.load(sandbox);
      const mergedEnv = yield* mergeExecEnv(loaded.credentials, env);

      // Yielded directly rather than through `Effect.promise`: that wrapper is uninterruptible, so
      // terminating the operation left the request running — the tool handler reported "Operation
      // was terminated" while the fetch underneath it stayed open.
      //
      // A request failure is reported as a failed command rather than raised. `Operation.make` has no
      // error channel, so a typed failure escaping here is not part of the operation's contract and
      // reaches the tool runtime as a result missing every declared key ("Missing key at [stdout]").
      // A non-zero exit carrying the reason is also what the model can actually act on.
      return yield* sandboxMachine(sandbox).pipe(
        Effect.flatMap(({ machine }) =>
          background
            ? // A server that outlives the request: a detached process, whose id the caller can later attach to.
              machine.spawn({ command: 'bash', args: ['-c', command], cwd, env: mergedEnv, detached: true }).pipe(
                Effect.scoped,
                // Nothing reads this handle's output, so it is released rather than buffered for the job's lifetime.
                Effect.tap((process) =>
                  Effect.promise(() => Promise.all([process.stdout.cancel(), process.stderr.cancel()])),
                ),
                Effect.map(({ id }) => ({ stdout: '', stderr: '', exitCode: 0, success: true, processId: id })),
              )
            : machine.exec({ command, cwd, env: mergedEnv, timeout }),
        ),
        Effect.catch((error) =>
          Effect.succeed({
            stdout: '',
            stderr: `sandbox exec failed: ${error.message}`,
            exitCode: -1,
            success: false,
          }),
        ),
      );
    }),
  ),
);
