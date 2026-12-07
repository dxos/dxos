//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

import { OpaqueToolkit } from '@dxos/ai';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as ProcessManagerPlugin from '@dxos/app-framework/ProcessManagerPlugin';
import * as AppActivationEvents from '@dxos/app-toolkit/AppActivationEvents';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { ClientService } from '@dxos/client';
import {
  FeedTraceSink,
  ProcessManager,
  RemoteOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  RemoteTriggerManager,
  TriggerDispatcher,
  TriggerManager,
  TriggerStateStore,
} from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Service from '@dxos/compute/Service';
import * as Skill from '@dxos/compute/Skill';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Registry } from '@dxos/echo';
import { EdgeOperationInvoker, EdgeProcessManager, EdgeTriggerManager } from '@dxos/edge-compute';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';

//
// Capability Module
//
// Contributes application- and space-affinity `Capabilities.ServiceProvider` entries
// that together replace the former monolithic `RoutineCapabilities.ComputeRuntime`.
//
// Specs are declared at module level; runtime state (the `Client`, contributed
// capability lists, etc.) is resolved via Effect-level requirements rather
// than captured from an outer scope.
//

/**
 * Gathers contributed {@link Capabilities.OperationHandler} sets from the
 * {@link Capability.Service} and exposes them through the
 * {@link OperationHandlerSet.OperationHandlerProvider} tag so space-affinity
 * specs (e.g. {@link OperationsToRegistrySpec}) can consume them through the
 * normal LayerStack resolution path.
 */
const OperationHandlerProviderSpec = Service.provide(OperationHandlerSet.OperationHandlerProvider, {
  lifecycle: 'application',
  // The layer service, not `Capabilities.AtomRegistry`: a capability is no service the stack provides, so naming it
  // here pruned this spec and every space spec built on the provider.
  requires: [Capability.Service, AtomRegistry.AtomRegistry],
  make: () =>
    Layer.unwrap(
      Effect.gen(function* () {
        // Live view (not a one-shot snapshot): handlers contributed after materialization — e.g. by
        // a plugin enabled later — still reach subsequent reads. The manager memoizes one atom per
        // capability, so `reactive` reads the current contributions and re-merges when they change.
        const registry = yield* AtomRegistry.AtomRegistry;
        const sets = yield* Capability.atom(Capabilities.OperationHandler);
        return OperationHandlerSet.provide(OperationHandlerSet.reactive(registry, sets));
      }),
    ),
});

const RegistrySpec = Service.provide(Registry.Service, {
  lifecycle: 'application',
  requires: [ClientService],
  make: () =>
    Layer.unwrap(
      Effect.gen(function* () {
        const client = yield* ClientService.client;
        return Layer.succeed(Registry.Service, client.graph.registry);
      }),
    ),
});

const OpaqueToolkitSpec = Service.provide(OpaqueToolkit.OpaqueToolkitProvider, {
  lifecycle: 'application',
  requires: [Capability.Service, Plugin.Service],
  make: () =>
    Layer.unwrap(
      Effect.gen(function* () {
        const capabilities = yield* Capability.Service;
        const pluginManager = yield* Plugin.Service;
        // Latched on success only: a fire-and-forget activation left the very first read — the one
        // a trigger-fired routine makes — returning a skill-less toolkit for the whole run, and a
        // latch set before the attempt made a failure permanent and silent.
        let skillsReady = false;
        const ensureSkills = Effect.suspend(() =>
          skillsReady
            ? Effect.void
            : pluginManager.activate(AppActivationEvents.AssistantStart).pipe(
                Effect.tap(() =>
                  Effect.sync(() => {
                    skillsReady = true;
                  }),
                ),
                Effect.tapError((error) =>
                  Effect.sync(() => log.warn('assistant skills activation failed', { error: String(error) })),
                ),
                Effect.ignore,
              ),
        );
        return Layer.succeed(OpaqueToolkit.OpaqueToolkitProvider, {
          // Toolkit materialization is the headless demand signal for the assistant feature (a
          // trigger-fired routine reaches here with no assistant UI open); skills ride the
          // assistant's start event, so the read has to happen after it lands.
          getToolkit: () =>
            ensureSkills.pipe(Effect.map(() => OpaqueToolkit.merge(...capabilities.getAll(AppCapabilities.Toolkit)))),
        });
      }),
    ),
});

const OperationsToRegistrySpec = Service.provide(Registry.Service, {
  lifecycle: 'space',
  requires: [Registry.Service, OperationHandlerSet.OperationHandlerProvider, Capability.Service, Plugin.Service],
  make: () =>
    Layer.effect(
      Registry.Service,
      Effect.gen(function* () {
        const capabilities = yield* Capability.Service;
        const registry = yield* Registry.Service;
        const pluginManager = yield* Plugin.Service;
        // The snapshot below is one-shot, so every handler module must have contributed before it
        // runs. Today none declares an `activatesOn`, which makes that true by accident — a
        // one-line gate on any of them would silently drop its definitions from the registry.
        // Pulling Idle first makes the requirement explicit and survives that change.
        yield* pluginManager.activate(ActivationEvents.Idle).pipe(
          Effect.tapError((error) =>
            Effect.sync(() =>
              log.warn('idle activation failed before operation registration', { error: String(error) }),
            ),
          ),
          Effect.ignore,
        );
        // Registration needs only the definitions: keyed sets enumerate them without loading
        // any handler body; unkeyed sets still force their own handlers (per-set, not global).
        const sets = capabilities.getAll(Capabilities.OperationHandler);
        const sources = yield* Effect.promise(() =>
          Promise.all(sets.map((set) => (set.definitions ? set.definitions() : set.getHandlers()))),
        );
        const definitions = sources.flat();
        // The only point every operation in the app is visible at once. Tool names derive from keys
        // non-injectively (`Skill.toolName`), so two keys can claim one name — which the resolver
        // would only surface once a model asked for it.
        const collisions = Skill.findToolNameCollisions(definitions);
        invariant(
          collisions.size === 0,
          `Operations collide on derived tool name: ${[...collisions]
            .map(([name, keys]) => `${name} <- ${keys.join(', ')}`)
            .join('; ')}`,
        );
        registry.add(definitions.map((definition) => Operation.serialize(definition)));
        return registry;
      }),
    ),
});

/**
 * In-memory trigger state. Loses state across restarts but works in both
 * browser and CLI/Node contexts. Hosts that need durable storage should
 * contribute a replacement provider that provides {@link TriggerStateStore}
 * backed by a persistent `KeyValueStore` (e.g. `BrowserKeyValueStore` or
 * `BunKeyValueStore`).
 */
const TriggerStateStoreSpec = Service.provide(TriggerStateStore, {
  lifecycle: 'application',
  make: () => TriggerStateStore.layerMemory,
});

//
// Space-affinity specs.
//

const FeedTraceSinkSpec = Service.provide(FeedTraceSink.FeedTraceSink, {
  lifecycle: 'space',
  requires: [Database.Service],
  make: () => FeedTraceSink.layerLive,
});

/**
 * Application-scoped remote operation invoker (EDGE): what an `on: 'edge'` invocation runs through, one request to
 * EDGE's operation host rather than a spawned process. Each call names its space, so one instance serves every
 * space. Uses EDGE whenever an edge service is configured, otherwise a no-op that refuses the call.
 */
const RemoteOperationInvokerSpec = Service.provide(RemoteOperationInvoker.Service, {
  lifecycle: 'application',
  requires: [ClientService],
  make: () =>
    Layer.unwrap(
      Effect.gen(function* () {
        const client = yield* ClientService.client;
        const edgeUrl = client.config.values.runtime?.services?.edge?.url;
        return edgeUrl ? EdgeOperationInvoker.fromClient(client) : RemoteOperationInvoker.layerNoop;
      }),
    ),
});

/**
 * Space-scoped remote (EDGE) trigger manager, consumed by the aggregate
 * {@link TriggerManager}. Uses the EDGE implementation whenever an edge service
 * is configured (a trigger is routed here by its own `remote` flag, so the
 * manager should exist wherever edge is reachable), otherwise a no-op.
 */
const RemoteTriggerManagerSpec = Service.provide(RemoteTriggerManager.Service, {
  lifecycle: 'space',
  requires: [ClientService, AtomRegistry.AtomRegistry],
  make: (context) =>
    Layer.unwrap(
      Effect.gen(function* () {
        invariant(context.space, 'space context required for RemoteTriggerManager');
        const client = yield* ClientService.client;
        const edgeUrl = client.config.values.runtime?.services?.edge?.url;
        return edgeUrl ? EdgeTriggerManager.fromClient(client, context.space) : RemoteTriggerManager.layerNoop;
      }),
    ),
});

/**
 * Application-scoped remote (EDGE) process manager: the progress meter's cancel control and the
 * process-control surface an agent asked for with `location: 'edge'` is spawned on. Uses the EDGE
 * implementation whenever an edge service is configured, otherwise a read-only no-op. One instance
 * serves every space — both cancel and process control take the space they address — so this stays
 * application-scoped even though processes are per-space.
 */
const RemoteProcessManagerSpec = Service.provide(RemoteProcessManager.Service, {
  lifecycle: 'application',
  requires: [ClientService, AtomRegistry.AtomRegistry, RemoteTraceMonitor.Service],
  make: () =>
    Layer.unwrap(
      Effect.gen(function* () {
        const client = yield* ClientService.client;
        const edgeUrl = client.config.values.runtime?.services?.edge?.url;
        if (!edgeUrl) {
          return RemoteProcessManager.layerNoop;
        }
        // Commands are queued into the process registry's own store, so a spawn issued offline — or
        // while EDGE is mid-deploy — survives the reload rather than being lost at the call.
        const kvStore = yield* KeyValueStore.KeyValueStore;
        return EdgeProcessManager.fromClient(client, { kvStore, onConnected: onNetworkOnline });
      }),
    ).pipe(Layer.provide(ProcessManagerPlugin.storageLayer)),
});

/**
 * Subscribes to the browser's own back-online transition, which is the cheapest true signal that
 * EDGE may be reachable again; elsewhere (Node, a worker with no `window`) the queue recovers on its
 * backoff alone.
 */
const onNetworkOnline = (listener: () => void): (() => void) => {
  if (typeof globalThis.addEventListener !== 'function') {
    return () => {};
  }
  globalThis.addEventListener('online', listener);
  return () => globalThis.removeEventListener('online', listener);
};

/**
 * Application-scoped {@link RemoteTraceMonitor.Service}: the swarm-backed monitor contributed by
 * plugin-client when a client is available, else {@link RemoteTraceMonitor.layerNoop}.
 */
const RemoteTraceMonitorSpec = Service.provide(RemoteTraceMonitor.Service, {
  lifecycle: 'application',
  requires: [Capability.Service],
  make: () =>
    Layer.unwrap(
      Effect.gen(function* () {
        const capabilities = yield* Capability.Service;
        const monitors = capabilities.getAll(Capabilities.RemoteTraceMonitor);
        return monitors.length > 0
          ? Layer.succeed(RemoteTraceMonitor.Service, monitors[0])
          : RemoteTraceMonitor.layerNoop;
      }),
    ),
});

const TriggerDispatcherSpec = Service.provide(TriggerDispatcher, {
  lifecycle: 'space',
  requires: [Database.Service, TriggerStateStore, ProcessManager.ProcessManagerService, AtomRegistry.AtomRegistry],
  make: () => TriggerDispatcher.layer({ timeControl: 'natural' }),
});

/**
 * Aggregate {@link Trigger.ManagerService} over the local
 * {@link TriggerDispatcher} and the remote {@link RemoteTriggerManager.Service}.
 * Provides a unified view of trigger state across local and edge environments.
 */
const TriggerManagerSpec = Service.provide(Trigger.ManagerService, {
  lifecycle: 'space',
  requires: [TriggerDispatcher, Database.Service, AtomRegistry.AtomRegistry, RemoteTriggerManager.Service],
  make: () => TriggerManager.layer,
});

export default Capability.makeModule(() =>
  Effect.succeed([
    Capability.contributeAll(Capabilities.ServiceProvider, [
      OperationHandlerProviderSpec,
      RegistrySpec,
      OpaqueToolkitSpec,
      OperationsToRegistrySpec,
      TriggerStateStoreSpec,
      FeedTraceSinkSpec,
      TriggerDispatcherSpec,
      RemoteTriggerManagerSpec,
      TriggerManagerSpec,
      RemoteOperationInvokerSpec,
      RemoteTraceMonitorSpec,
      RemoteProcessManagerSpec,
    ]),
    Capability.contribute(Capabilities.TraceSink, ({ resolver }) => FeedTraceSink.makeRoutingSink({ resolver })),
  ]),
);
