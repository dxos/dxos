//
// Copyright 2026 DXOS.org
//

import * as TauriMachine from '@dxos/compute-runtime/tauri-machine';
import type * as MachineService from '@dxos/compute/MachineService';

/** The desktop the app runs on, through the desktop capability's scoped `bash -c`. */
export const provider: MachineService.ProviderFactory | undefined = TauriMachine.provider();
