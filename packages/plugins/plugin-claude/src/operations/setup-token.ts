//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';

import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';

import { ClaudeCodeOperation } from '#types';

import { ClaudeSetupTokenError } from '../errors.ts';
import { SETUP_TOKEN_SCRIPT, parseSetupToken } from '../setup-token.ts';

// Long enough for a person to finish signing in to Claude in their browser.
const SIGN_IN_TIMEOUT = Duration.minutes(10);

const handler: Operation.WithHandler<typeof ClaudeCodeOperation.CreateSetupToken> =
  ClaudeCodeOperation.CreateSetupToken.pipe(
    Operation.withHandler(() =>
      Effect.gen(function* () {
        const { exitCode, stdout, stderr } = yield* MachineService.exec({ command: SETUP_TOKEN_SCRIPT }).pipe(
          Effect.mapError((error) => new ClaudeSetupTokenError({ message: error.message, cause: error })),
        );
        const token = parseSetupToken(stdout);
        if (token === undefined) {
          return yield* Effect.fail(
            new ClaudeSetupTokenError({
              message: `\`claude setup-token\` did not print a token (exit ${exitCode}). Is Claude Code installed?`,
              context: { stderr: stderr.slice(-500) },
            }),
          );
        }

        return { token };
      }).pipe(
        Effect.timeoutOrElse({
          duration: SIGN_IN_TIMEOUT,
          orElse: () => Effect.fail(new ClaudeSetupTokenError({ message: 'Signing in to Claude timed out.' })),
        }),
      ),
    ),
  );

export default handler;
