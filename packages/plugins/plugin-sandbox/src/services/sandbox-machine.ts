//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as MachineService from '@dxos/compute/MachineService';
import { Database, type Ref } from '@dxos/echo';

import type * as Sandbox from '../types/Sandbox.ts';

/** The machine a sandbox object stands for, in the current space. */
export const sandboxMachine = Effect.fn('sandboxMachine')(function* (sandbox: Ref.Ref<Sandbox.Sandbox>) {
  const { db } = yield* Database.Service;
  const loaded = yield* Database.load(sandbox);
  const machine = yield* MachineService.get({
    provider: MachineService.SANDBOX_PROVIDER,
    spaceId: db.spaceId,
    id: loaded.id,
  });
  return { sandbox: loaded, machine };
});
