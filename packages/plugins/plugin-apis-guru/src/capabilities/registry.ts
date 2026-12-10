//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';

import { make } from '../registry.ts';

export default Capability.makeModule(() => Effect.succeed(Capability.contribute(Capabilities.ServiceRegistry, make())));
