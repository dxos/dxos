//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as ScriptRunner from '@dxos/compute-runtime/script-runner';
import * as Service from '@dxos/compute/Service';
import { Database } from '@dxos/echo';

import { ScriptCapabilities } from '#types';

/**
 * Runs `Script` objects in this app, just in time, against the space the run was asked for: a script
 * operation invoked locally (`Operation.invoke(Operation.makeScript(…), input, { spaceId })`) lands here.
 *
 * The runner, its module table and the esbuild WASM it transpiles with load on the first run, not at
 * boot, since this provider is collected at startup.
 */
const makeProvider = (capabilities: Capability.Service['Service']) =>
  Service.provide(ScriptRunner.Service, {
    lifecycle: 'space',
    requires: [Database.Service],
    make: () =>
      Layer.effect(
        ScriptRunner.Service,
        Effect.gen(function* () {
          const context = yield* Effect.context<Database.Service>();
          const { ModuleRunner, SCRIPT_MODULES, transpile } = yield* Effect.promise(
            () => import('../runtime/browser.ts'),
          );
          // Read at the first run rather than at boot, so modules from plugins activated later are included.
          const contributed = yield* Capability.getAll(ScriptCapabilities.Module).pipe(
            Effect.provideService(Capability.Service, capabilities),
          );
          const modules = {
            ...Object.fromEntries(contributed.map(({ specifier, load }) => [specifier, load])),
            ...SCRIPT_MODULES,
          };
          return ModuleRunner.make({ modules, transpile, context });
        }),
      ),
  });

export default Capability.makeModule(() =>
  Effect.map(Capability.Service, (capabilities) =>
    Capability.contribute(Capabilities.ServiceProvider, makeProvider(capabilities)),
  ),
);
