//
// Copyright 2026 DXOS.org
//

import type * as MachineService from '@dxos/compute/MachineService';

/** A browser or a worker cannot start processes; a plugin may still contribute a host (a dev server's route). */
export const provider: MachineService.ProviderFactory | undefined = undefined;
