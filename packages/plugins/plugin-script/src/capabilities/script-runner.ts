//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as ScriptRunner from '@dxos/compute-runtime/script-runner';
import * as LayerSpec from '@dxos/compute/LayerSpec';
import { Database } from '@dxos/echo';

/**
 * Runs `Script` objects in this app, just in time, against the space the run was asked for: a script
 * operation invoked locally (`Operation.invoke(Operation.makeScript(…), input, { spaceId })`) lands here.
 *
 * The runner, its module table and the esbuild WASM it transpiles with load on the first run, not at
 * boot, since this spec is collected at startup.
 */
const ScriptRunnerSpec = LayerSpec.make(
  {
    affinity: 'space',
    requires: [Database.Service],
    provides: [ScriptRunner.Service],
  },
  () =>
    Layer.effect(
      ScriptRunner.Service,
      Effect.gen(function* () {
        const context = yield* Effect.context<Database.Service>();
        const { ModuleRunner, SCRIPT_MODULES, transpile } = yield* Effect.promise(
          () => import('../runtime/browser.ts'),
        );
        return ModuleRunner.make({ modules: SCRIPT_MODULES, transpile, context });
      }),
    ),
);

export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(Capabilities.LayerSpec, ScriptRunnerSpec)),
);
