//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as NodeMachine from '@dxos/compute-runtime/node-machine';

/** Lets a process run commands on the host where it is Node.js, the Claude Code process among them. */
export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(Capabilities.MachineProvider, NodeMachine.provider)),
);
