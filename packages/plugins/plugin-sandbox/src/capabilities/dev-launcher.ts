//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as MachineService from '@dxos/compute/MachineService';

import { requestEndpoint } from '../services/dev-host.ts';
import * as HttpBackend from '../services/HttpBackend.ts';
import type * as SandboxBackend from '../types/SandboxBackend.ts';
import * as SandboxCapabilities from '../types/SandboxCapabilities.ts';

/**
 * Runs local sandboxes for a page a vite dev server serves, through the helper the dev server starts
 * (`SandboxVitePlugin`): the same helper the desktop app runs as `dx-sandbox`.
 */
export default Capability.makeModule(() =>
  Effect.sync(() => {
    let current: Promise<SandboxBackend.Backend> | undefined;
    const backend = Effect.tryPromise({
      try: () =>
        (current ??= requestEndpoint()
          // `localhost`, not `127.0.0.1`: the helper admits only a loopback `Host` it can name.
          .then(({ port, token }) => HttpBackend.make(`http://localhost:${port}`, token))
          .catch((error) => {
            current = undefined;
            throw error;
          })),
      catch: (cause) =>
        new MachineService.MachineError({
          message: `could not reach the dev server's sandbox host: ${cause instanceof Error ? cause.message : String(cause)}`,
          cause,
        }),
    });
    return Capability.contribute(SandboxCapabilities.LocalLauncher, { backend });
  }),
);
