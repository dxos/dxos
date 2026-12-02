//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';

import { DevServerMachine } from '#shell';

/** The developer's machine as the `host`, for a page served by a vite dev server with the dev shell's route. */
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(
      Capabilities.MachineProvider,
      Effect.sync(() => DevServerMachine.provider()),
    ),
  ),
);
