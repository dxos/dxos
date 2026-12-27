//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { ConfigService } from '@dxos/config';

import { CommandError } from './errors.ts';

/**
 * Refuses a command that works on the profile's own files while `DX_HOST` points the CLI at an app: the data the user
 * means is the app's, and the files of the unused local profile are not a stand-in for it.
 */
export const requireLocalProfile = Effect.fnUntraced(function* (command: string) {
  const config = yield* ConfigService;
  if (config.values.runtime?.client?.remoteSource) {
    return yield* Effect.fail(
      new CommandError({
        message: `\`${command}\` works on the files of a local profile, and cannot run in the app that DX_HOST selects. Unset DX_HOST to use it.`,
      }),
    );
  }
});
