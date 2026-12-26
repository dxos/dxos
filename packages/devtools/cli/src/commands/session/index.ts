//
// Copyright 2026 DXOS.org
//

import * as Command from 'effect/cli/Command';

import { prompt } from './prompt.ts';

export const session = Command.make('session').pipe(
  Command.withDescription('Work with the agent sessions (chats) of an open Composer app.'),
  Command.withSubcommands([prompt]),
);
