//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import { type SpaceId } from '@dxos/keys';

import { SheetCapabilities } from '#types';

/**
 * Builds the per-space compute graph registry by adapting the shared
 * {@link Capabilities.ProcessManagerRuntime} into a
 * {@link FunctionsRuntimeProvider} whose invocations run in the sheet's space.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const processManagerRuntime = yield* Capabilities.ProcessManagerRuntime;

    // Async import removes direct dependency on hyperformula.
    const { defaultPlugins, ComputeGraphRegistry } = yield* Effect.tryPromise(
      () => import('@dxos/compute-hyperformula'),
    );

    const computeGraphRegistry = new ComputeGraphRegistry({
      plugins: defaultPlugins,
      computeRuntime: {
        getRuntime: (spaceId: SpaceId) => ({
          runPromise: <A, E>(effect: Effect.Effect<A, E, Operation.Service>) =>
            processManagerRuntime.runPromise(
              // The invoker is the runtime's own, not a space-scoped service; the space reaches the run as an option.
              effect.pipe(Effect.provide(Operation.withInvocationOptions({ spaceId }))),
            ),
        }),
      },
    });

    return Capability.contribute(SheetCapabilities.ComputeGraphRegistry, computeGraphRegistry);
  }),
);
