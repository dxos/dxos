//
// Copyright 2025 DXOS.org
//

import * as Command from 'effect/cli/Command';
import * as Options from 'effect/cli/Flag';
import * as Prompt from 'effect/cli/Prompt';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as FileSystem from 'effect/FileSystem';

import { CommandConfig, print } from '@dxos/cli-util';
import { DX_DATA, getProfilePath } from '@dxos/client-protocol';
import { ConfigService } from '@dxos/config';

import { requireLocalProfile } from '../local.ts';
import { printProfileReset } from './util.ts';

export const reset = Command.make(
  'reset',
  {
    force: Options.Boolean('force').pipe(
      Options.withDefault(false),
      Options.withDescription('Skip confirmation prompt'),
    ),
  },
  Effect.fnUntraced(function* ({ force }) {
    yield* requireLocalProfile('dx profile reset');
    const fs = yield* FileSystem.FileSystem;
    const config = yield* ConfigService;
    const { json, profile } = yield* CommandConfig;
    const path = config.values.runtime?.client?.storage?.dataRoot ?? getProfilePath(DX_DATA, profile);
    if (!force) {
      const confirmed = yield* Prompt.Confirm({
        message: `Are you sure you want to reset the profile (${profile})?`,
        initial: false,
      });
      if (!confirmed) {
        return;
      }
    }

    yield* fs.remove(path, { recursive: true });
    if (json) {
      yield* Console.log(JSON.stringify({ profile, reset: true }, null, 2));
    } else {
      yield* Console.log(print(printProfileReset(profile)));
    }
  }),
);
