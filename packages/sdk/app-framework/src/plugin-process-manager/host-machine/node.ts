//
// Copyright 2026 DXOS.org
//

import * as NodeMachine from '@dxos/compute-runtime/node-machine';
import type * as MachineService from '@dxos/compute/MachineService';

/** The machine this Node.js process runs on (a CLI, a test, an EDGE-less server). */
export const provider: MachineService.ProviderFactory | undefined = NodeMachine.provider;
