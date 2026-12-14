//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';

import { AgentDemoProcess, MandelbrotProcess } from '../processes/index.ts';

//
// Capability Module
//

export default Capability.makeModule(() =>
  Effect.succeed(Capability.contributeAll(Capabilities.DurableOperation, [MandelbrotProcess, AgentDemoProcess])),
);
