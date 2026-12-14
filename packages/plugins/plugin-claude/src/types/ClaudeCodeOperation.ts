//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/echo';

/**
 * Makes a Claude subscription token on this computer by running `claude setup-token`, which signs the person
 * in through their browser. Runs only where the runtime has a host machine (`MachineService.host`).
 */
export const CreateSetupToken = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.claude.createSetupToken'),
    name: 'Set Up Claude Code Token',
    description: 'Runs `claude setup-token` on this computer and returns the subscription token it prints.',
    icon: 'ph--terminal-window--regular',
  },
  input: Schema.Void,
  output: Schema.Struct({ token: Schema.String }),
  services: [MachineService.MachineService],
});
