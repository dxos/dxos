//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';
import { build } from 'esbuild-wasm';

import { AiService } from '@dxos/ai';
import {
  ProcessManager,
  ProcessOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  ScriptRunner,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Database, DXN, Obj, Ref, type Type } from '@dxos/echo';

import * as ModuleRunner from '../runtime/ModuleRunner.ts';
import { SCRIPT_MODULES } from '../runtime/modules.ts';
import { type RunResult, runOnce } from '../runtime/run-once.ts';

export type { RunResult, StageCounts } from '../runtime/run-once.ts';

export type PipelineTestLayerOptions = {
  /** Every type the scripts and the operations they call read or write. */
  readonly types?: Type.AnyEntity[];
  /** The operations the scripts call; registered where a script's `dxn:` import finds them. */
  readonly handlers?: OperationHandlerSet.OperationHandlerSet;
  /** The model the scripts' stages call, e.g. `TestAiService()` from `@dxos/ai/testing`, which replays fixtures. */
  readonly ai: Layer.Layer<AiService.AiService>;
};

/**
 * A space in memory that runs pipeline scripts as the app does: each run is a process of its own, served by the module
 * runner, whose `dxn:` imports resolve from the space's types and the registry's operations.
 */
export const PipelineTestLayer = ({
  types = [],
  handlers = OperationHandlerSet.make(),
  ai,
}: PipelineTestLayerOptions) =>
  ProcessOperationInvoker.layer.pipe(
    Layer.provideMerge(UnifiedProcessManager.layer),
    Layer.provideMerge(
      ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(Layer.provide(Verifier.layer())),
    ),
    Layer.provideMerge(RemoteProcessManager.layerNoop),
    Layer.provideMerge(RemoteTraceMonitor.layerNoop),
    Layer.provide(ServiceBroker.layerRequirements(ScriptRunner.Service, Database.Service, AiService.AiService)),
    Layer.provide(
      Layer.effect(
        ScriptRunner.Service,
        Effect.gen(function* () {
          const context = yield* Effect.context<Database.Service>();
          const operations = yield* OperationHandlerSet.OperationHandlerProvider;
          return ModuleRunner.make({
            modules: SCRIPT_MODULES,
            transpile: ModuleRunner.makeTranspile(build),
            context,
            operations,
          });
        }),
      ),
    ),
    Layer.provide(ai),
    Layer.provide(KeyValueStore.layerMemory),
    Layer.provideMerge(OperationHandlerSet.provide(handlers)),
    Layer.provideMerge(Registry.layer),
    Layer.provide(Layer.succeed(Trace.TraceSink, { write: () => {} })),
    Layer.provideMerge(TestDatabaseLayer({ types })),
  );

/** Puts the operations in the space's registry, which is where a script's `dxn:` import finds them in the app. */
export const registerOperations = (handlers: OperationHandlerSet.OperationHandlerSet) =>
  Effect.gen(function* () {
    const { db } = yield* Database.Service;
    db.registry.add(handlers.definitions().map((definition) => Operation.serialize(definition)));
  });

/**
 * Runs a pipeline routine's script once, as its trigger fires it: with the trigger's input, in a process of its own.
 * Answers with what the script printed and each stage's counts.
 */
export const runPipeline = Effect.fnUntraced(function* (routine: Routine.Routine) {
  const runnable = Routine.runnableRef(routine);
  const script = runnable ? yield* Database.load(runnable) : undefined;
  if (!Obj.instanceOf(Script.Script, script)) {
    return yield* Effect.die(new Error('The routine does not run a script.'));
  }
  const trigger = routine.triggers[0] ? yield* Database.load(routine.triggers[0]) : undefined;
  const result: RunResult = yield* runOnce(
    Operation.makeScript({
      meta: { key: DXN.make('org.dxos.operation.script.run'), name: script.name },
      source: Operation.scriptRef(Ref.make(script)),
    }),
    trigger?.input,
    { spaceId: yield* Database.spaceId },
  );
  return result;
});
