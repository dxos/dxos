//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';

import { providerFromCapabilities } from '../services/layer.ts';

/**
 * Sandboxes as machines: EDGE's, and this machine's where it can run them. One provider for the
 * application, since local sandboxes share proxies and per-sandbox command locks.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const provider = providerFromCapabilities(yield* Capability.Service);
    return Capability.contribute(Capabilities.MachineProvider, Effect.succeed(provider));
  }),
);
