//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';

import {
  ProcessManager,
  RemoteProcessManager,
  RemoteTraceMonitor,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';

/**
 * A real process manager for a test that calls the `eval` tool outside an agent: each call spawns its
 * script through it. The code's own operations come from the toolkit, so the manager serves none; its
 * processes reach the services of `broker`, none by default, and their durable trace messages go to `sink`.
 */
export const makeProcessManager = async (
  broker: ServiceBroker.ServiceBroker = ServiceBroker.empty,
  sink: Trace.Sink = Trace.noopSink,
): Promise<{
  readonly manager: Process.Manager;
  readonly dispose: () => Promise<void>;
}> => {
  const runtime = ManagedRuntime.make(
    UnifiedProcessManager.layer.pipe(
      Layer.provideMerge(
        ProcessManager.layer({ idGenerator: ProcessManager.SequentialIdGenerator }).pipe(
          Layer.provide(Verifier.layer()),
        ),
      ),
      Layer.provideMerge(RemoteProcessManager.layerNoop),
      Layer.provideMerge(RemoteTraceMonitor.layerNoop),
      Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, broker)),
      Layer.provide(KeyValueStore.layerMemory),
      Layer.provide(OperationHandlerSet.provide(OperationHandlerSet.make())),
      Layer.provideMerge(Registry.layer),
      Layer.provide(Layer.succeed(Trace.TraceSink, sink)),
    ),
  );
  const manager = await runtime.runPromise(Effect.service(Process.ManagerService));
  return { manager, dispose: () => runtime.dispose() };
};
