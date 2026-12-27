//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';

import { SandboxOperation } from '#types';

import { sandboxMachine } from '../../services/sandbox-machine.ts';

export default SandboxOperation.ExposePort.pipe(
  Operation.withHandler(
    Effect.fn('SandboxExposePort')(function* ({ sandbox, port, command, cwd }) {
      const { machine } = yield* sandboxMachine(sandbox).pipe(Effect.orDie);
      if (!machine.exposePort) {
        return yield* Effect.die(
          new MachineService.MachineError({ message: 'Local sandboxes cannot expose ports; use EDGE.' }),
        );
      }
      const { url } = yield* machine.exposePort(port, { command, cwd }).pipe(Effect.orDie);
      return { url };
    }),
  ),
);
