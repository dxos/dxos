//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';

import { make } from '../registry.ts';
import { spaceToken } from '../token.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const manager = yield* Capability.Service;
    // The broker is looked up per run: the process manager contributes it after this module activates.
    const token = spaceToken(() => manager.getAll(Capabilities.ServiceBroker)[0]);
    return Capability.contribute(Capabilities.ServiceRegistry, make({ token }));
  }),
);
