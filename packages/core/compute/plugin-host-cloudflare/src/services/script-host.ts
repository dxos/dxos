//
// Copyright 2026 DXOS.org
//

import * as Layer from 'effect/Layer';

import * as ScriptHost from '@dxos/compute/ScriptHost';
import * as Service from '@dxos/compute/Service';
import { type PluginProtocol } from '@dxos/protocols';

/**
 * `ScriptHost.Service` from EDGE's `COMPUTE.runScript` (EDGE spec D-36): a bundle cannot evaluate code, so code mode
 * runs its scripts in isolates EDGE keeps. None where the EDGE that runs the bundle hosts no scripts.
 */
export const scriptHost = (
  compute: PluginProtocol.OperationHost | undefined,
  refresh: () => Promise<void>,
): Service.AnyProvider[] => {
  const runScript = compute?.runScript?.bind(compute);
  return runScript === undefined
    ? []
    : [
        Service.provide(ScriptHost.Service, {
          lifecycle: 'application',
          make: () => Layer.succeed(ScriptHost.Service, { runScript, refresh }),
        }),
      ];
};
