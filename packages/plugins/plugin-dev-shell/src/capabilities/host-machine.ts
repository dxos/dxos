//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as MachineService from '@dxos/compute/MachineService';

import { DevServerMachine } from '#shell';

/**
 * The developer's machine through the dev server serving this page: as `dev-server`, which the dev shell's operations
 * use, and as the `host` where the platform has none (a browser); a platform host is listed first and wins.
 */
export default Capability.makeModule(() =>
  Effect.succeed([
    Capability.contribute(
      Capabilities.MachineProvider,
      Effect.sync(() => DevServerMachine.provider()),
    ),
    Capability.contribute(
      Capabilities.MachineProvider,
      Effect.sync(() => DevServerMachine.provider({ provider: MachineService.HOST_PROVIDER })),
    ),
  ]),
);
