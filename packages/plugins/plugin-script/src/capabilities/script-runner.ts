//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as ScriptRunner from '@dxos/compute-runtime/script-runner';
import * as Service from '@dxos/compute/Service';
import { Database } from '@dxos/echo';

import { ScriptCapabilities } from '#types';

/** The browser loads esbuild's WASM by URL, which Node has no use for (a CLI or an eval harness runs scripts too). */
const loadRuntime = () =>
  typeof window === 'undefined' ? import('../runtime/node.ts') : import('../runtime/browser.ts');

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
          const { ModuleRunner, SCRIPT_MODULES, transpile } = yield* Effect.promise(loadRuntime);
          // The set the app's invoker runs, so a script resolves by key exactly the operations it can invoke.
          const operations = yield* Capability.getOption(Capabilities.OperationHandlers).pipe(
            Effect.provideService(Capability.Service, capabilities),
          );
          const added = yield* Capability.getAll(ScriptCapabilities.Modules).pipe(
            Effect.provideService(Capability.Service, capabilities),
          );
          return ModuleRunner.make({
            // The plugin's own modules win, so an app cannot swap the `Effect` or `Operation` the runtime reads.
            modules: { ...Object.fromEntries(added.flatMap((modules) => Object.entries(modules))), ...SCRIPT_MODULES },
            transpile,
            context,
            operations: Option.getOrUndefined(operations),
          });
        }),
      ),
  });

export default Capability.makeModule(() =>
  Effect.map(Capability.Service, (capabilities) =>
    Capability.contribute(Capabilities.ServiceProvider, makeProvider(capabilities)),
  ),
);
