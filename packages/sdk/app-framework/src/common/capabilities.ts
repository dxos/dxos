//
// Copyright 2025 DXOS.org
//

import type * as Command$ from 'effect/cli/Command';
import * as Effect from 'effect/Effect';
import type * as Exit$ from 'effect/Exit';
import type * as Fiber$ from 'effect/Fiber';
import type * as Layer$ from 'effect/Layer';
import type * as ManagedRuntime$ from 'effect/ManagedRuntime';
import * as Option from 'effect/Option';
import type * as Atom from 'effect/reactivity/Atom';
import type * as Registry from 'effect/reactivity/AtomRegistry';
import type { FC, PropsWithChildren } from 'react';

import type {
  ProcessManager as ProcessManager$,
  RemoteTraceMonitor as RemoteTraceMonitor$,
} from '@dxos/compute-runtime';
import type * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import type * as Service from '@dxos/compute/Service';
import * as ComputeServiceBroker from '@dxos/compute/ServiceBroker';
import type * as ComputeServiceRegistry from '@dxos/compute/ServiceRegistry';
import * as Trace from '@dxos/compute/Trace';
import { OperationInvoker as OperationInvoker$ } from '@dxos/operation';

import { Capability as Capability$, Plugin as Plugin$, type PluginManager as PluginManager$ } from '../core/index.ts';
import type {
  HistoryTracker as HistoryTracker$,
  UndoMapping as UndoMapping$,
  UndoRegistry as UndoRegistry$,
} from '../plugin-process-manager/index.ts';
import type { Surface } from '../ui/index.ts';

/**
 * @category Capability
 */
export const PluginManager = Capability$.makeSingleton<PluginManager$.PluginManager>()(
  'org.dxos.app-framework.capability.pluginManager',
);

/**
 * @category Capability
 */
export const AtomRegistry = Capability$.makeSingleton<Registry.AtomRegistry>()(
  'org.dxos.app-framework.capability.atomRegistry',
);

export type ReactContext = Readonly<{
  id: string;
  dependsOn?: string[];
  context: FC<PropsWithChildren>;
}>;

/**
 * @category Capability
 */
export const ReactContext = Capability$.make<ReactContext>()('org.dxos.app-framework.capability.reactContext');

export type ReactRoot = Readonly<{ id: string; root: FC<PropsWithChildren> }>;

/**
 * @category Capability
 */
export const ReactRoot = Capability$.make<ReactRoot>()('org.dxos.app-framework.capability.reactRoot');

/** What a {@link BootGate} asks of the boot loader. */
export type BootGateState = Readonly<{
  /** Keeps the boot loader up, past startup, until it turns false. */
  pending: boolean;
  /** The line the loader shows while this gate holds it. */
  status?: string;
  /** Items done of total, shown after the status as `(done/total)` and updated in place. */
  count?: Readonly<{ done: number; total: number }>;
  /** Fraction (0 to 1) for the loader's ring while this gate holds it; absent while unknown. */
  progress?: number;
}>;

/**
 * Holds the boot loader up past startup while the host does work that leaves the app with nothing
 * to show, such as a database rebuild after an upgrade. The loader dismisses once no gate is pending;
 * a gate decides before then, since a dismissed loader does not come back.
 */
export type BootGate = Readonly<{ id: string; state: Atom.Atom<BootGateState> }>;

/**
 * @category Capability
 */
export const BootGate = Capability$.make<BootGate>()('org.dxos.app-framework.capability.bootGate');

/**
 * Surface definitions that can be either React components or Web Components.
 */
export type ReactSurface = Surface.Definition | readonly Surface.Definition[];

/**
 * @category Capability
 */
export const ReactSurface = Capability$.make<ReactSurface>()('org.dxos.app-framework.capability.reactSurface');

// The requirement channel stays open: a command's services are supplied partly by the contributing
// plugin and partly by the host — `CommandConfig` carries the host's global flags and is provided as
// an ambient layer by the host binary — so no single side can discharge them all. `CommandServices`
// in @dxos/cli-util names what a host owes; hosts should type their layer with it.
export type AnyCommand = Command$.Command<any, any, any, any, any>;

/**
 * @category Capability
 */
export const Command = Capability$.make<AnyCommand>()('org.dxos.app-framework.capability.command');

/**
 * @category Capability
 */
// The input channel is closed: a contributed layer is merged into whatever a host is assembling, so
// it has to carry its own requirements rather than expect the host to satisfy them.
export const Layer = Capability$.make<Layer$.Layer<any, any, never>>()('org.dxos.app-framework.capability.layer');

/**
 * A provider of a service: a contract, which the host serves to other hosts, or a plain Effect tag,
 * which stays in the host. A host builds each provider for its lifecycle, from the tags it requires.
 *
 * The process-manager module collects them into the `LayerStack` behind its service broker.
 *
 * @category Capability
 */
export const ServiceProvider = Capability$.make<Service.AnyProvider>()(
  'org.dxos.app-framework.capability.serviceProvider',
);

/**
 * A catalog of services too large to enumerate, such as an API marketplace. A broker never lists a registry's
 * services; it searches every contributed registry and resolves the listings they return.
 *
 * @category Capability
 */
export const ServiceRegistry = Capability$.make<ComputeServiceRegistry.ServiceRegistry>()(
  'org.dxos.app-framework.capability.serviceRegistry',
);

/**
 * A source of machines (the host, sandboxes). The process manager merges every contribution into the one
 * `MachineService` each compute process resolves, building each per process so what it spawns ends with it.
 *
 * @category Capability
 */
export const MachineProvider = Capability$.make<MachineService.ProviderFactory>()(
  'org.dxos.app-framework.capability.machineProvider',
);

/**
 * Context passed to {@link TraceSinkFactory} implementations when the
 * process-manager capability materialises contributed sinks.
 */
export interface TraceSinkFactoryContext {
  /**
   * Service broker backing the shared {@link ProcessManagerRuntime}. Use it
   * to resolve per-space (or per-process) services like `FeedTraceSink` when
   * building a routing sink.
   */
  readonly resolver: ComputeServiceBroker.ServiceBroker;
}

/**
 * Factory that builds a {@link Trace$.Sink} when the process-manager
 * capability is ready. Plugins that only need a static sink can ignore the
 * context (e.g. `() => myConsoleSink`); plugins that need per-space routing
 * can use {@link TraceSinkFactoryContext.resolver} to look up services.
 */
export type TraceSinkFactory = (ctx: TraceSinkFactoryContext) => Trace.Sink;

/**
 * Trace sink contribution.
 *
 * Plugins contribute {@link TraceSinkFactory} functions; the process-manager
 * capability invokes each factory with the runtime's
 * {@link ServiceBroker$.ServiceBroker}, collects the resulting
 * {@link Trace$.Sink}s, merges them via {@link Trace$.mergeSinks}, and
 * installs the merged sink as {@link Trace$.TraceSink} in the runtime layer
 * so every process writes to every contributed sink.
 *
 * @category Capability
 */
export const TraceSink = Capability$.make<TraceSinkFactory>()('org.dxos.app-framework.capability.traceSink');

/**
 * Source of ephemeral trace messages broadcast by remote runtimes over the space swarm (DX-1125).
 * Contributed by a client-aware plugin; the process-manager capability wires the first contribution
 * (or a no-op) into the aggregate {@link ProcessManager} so its `subscribeToTraceMessages` surfaces
 * remote progress alongside local.
 *
 * @category Capability
 */
export const RemoteTraceMonitor = Capability$.make<RemoteTraceMonitor$.Monitor>()(
  'org.dxos.app-framework.capability.remoteTraceMonitor',
);

/**
 * Service broker backing the shared {@link ProcessManagerRuntime}.
 *
 * Contributed by the process-manager capability module. Consumers can combine
 * it with {@link ServiceBroker$.provide} to build space-scoped layers without
 * having to go through the process-manager runtime:
 *
 * @example
 * ```ts
 * const resolver = yield* Capability.get(Capabilities.ServiceBroker);
 * yield* effect.pipe(
 *   Effect.provide(
 *     ServiceBroker.provide({ space }, Database.Service).pipe(
 *       Layer.provide(Layer.succeed(ServiceBroker.ServiceBroker, resolver)),
 *     ),
 *   ),
 * );
 * ```
 *
 * @category Capability
 */
export const ServiceBroker = Capability$.makeSingleton<ComputeServiceBroker.ServiceBroker>()(
  'org.dxos.app-framework.capability.serviceBroker',
);

/**
 * Process manager backing the shared {@link ProcessManagerRuntime}. Exposes the
 * live process tree (including inactive/terminated entries) via
 * {@link Process.Manager#processTreeAtom}.
 *
 * @category Capability
 */
export const ProcessManager = Capability$.makeSingleton<Process.Manager>()(
  'org.dxos.app-framework.capability.processManager',
);

/**
 * Services that are always available when running effects through a {@link ProcessManagerRuntime}.
 */
export type ProcessManagerRuntimeServices =
  | Capability$.Service
  | Plugin$.Service
  | ProcessManager$.ProcessManagerService
  | Operation.Service
  | ComputeServiceBroker.ServiceBroker;

/**
 * Runtime that runs effects requiring a fixed set of capability-manager and
 * process-manager services.
 *
 * The shape mirrors {@link ManagedRuntime$.ManagedRuntime} but deliberately does
 * not expose `dispose` – lifecycle is driven by the host plugin manager.
 */
export interface ProcessManagerRuntime {
  runPromise<A, E>(
    effect: Effect.Effect<A, E, ProcessManagerRuntimeServices>,
    options?: { readonly signal?: AbortSignal },
  ): Promise<A>;
  runPromiseExit<A, E>(
    effect: Effect.Effect<A, E, ProcessManagerRuntimeServices>,
    options?: { readonly signal?: AbortSignal },
  ): Promise<Exit$.Exit<A, E>>;
  runFork<A, E>(
    effect: Effect.Effect<A, E, ProcessManagerRuntimeServices>,
    options?: Effect.RunOptions,
  ): Fiber$.Fiber<A, E>;
  runSync<A, E>(effect: Effect.Effect<A, E, ProcessManagerRuntimeServices>): A;
}

/**
 * @category Capability
 */
export const ProcessManagerRuntime = Capability$.makeSingleton<ProcessManagerRuntime>()(
  'org.dxos.app-framework.capability.processManagerRuntime',
);

export type ManagedRuntime = ManagedRuntime$.ManagedRuntime<any, any>;

/**
 * @category Capability
 */
export const ManagedRuntime = Capability$.makeSingleton<ManagedRuntime>()(
  'org.dxos.app-framework.capability.managedRuntime',
);

//
// Operation System Capabilities
//

export const OperationHandler = Capability$.make<OperationHandlerSet.OperationHandlerSet>()(
  'org.dxos.app-framework.capability.operationHandler',
);

/**
 * A durable operation (`Operation.Durable`) a plugin contributes, which a host spawns as a process by its key. On EDGE
 * each process runs in a Durable Object facet of the plugin's bundle.
 * @category Capability
 */
export const DurableOperation = Capability$.make<Operation.Durable.Any>()(
  'org.dxos.app-framework.capability.durableOperation',
);

/** A service a host serves to a plugin's operations: every method takes and returns plain data. */
export type HostServiceProxy = Readonly<Record<string, (...args: readonly unknown[]) => Effect.Effect<unknown, Error>>>;

/**
 * Builds one of a plugin's services from a service its host serves, for a host (EDGE) that holds the service's state
 * elsewhere: the host's side crosses a wire as plain data, so the plugin's own codecs turn it back into the values
 * its operations use (refs, decoded schemas).
 */
export type HostServiceAdapter = {
  /** The key the host serves the wire service under. */
  readonly host: string;
  /** The key of the service it builds, which the plugin's operations require. */
  readonly service: string;
  readonly make: (host: HostServiceProxy) => unknown;
};

/**
 * @category Capability
 */
export const HostServiceAdapter = Capability$.make<HostServiceAdapter>()(
  'org.dxos.app-framework.capability.hostServiceAdapter',
);

/**
 * Merged, contribution-ordered view over all {@link OperationHandler} contributions — the same
 * set the operation invoker resolves against. Provided by ProcessManagerPlugin.
 * @category Capability
 */
export const OperationHandlers = Capability$.makeSingleton<OperationHandlerSet.OperationHandlerSet>()(
  'org.dxos.app-framework.capability.operationHandlers',
);

export type UndoMapping = UndoMapping$.UndoMapping;

/**
 * Undo mapping registration - contributed by plugins.
 * @category Capability
 */
export const UndoMapping = Capability$.make<UndoMapping[]>()('org.dxos.app-framework.capability.undoMapping');

/**
 * Operation invoker backed by the process manager. Spawns a process per
 * operation invocation; see `ProcessOperationInvoker` in `@dxos/compute-runtime`.
 */
export type OperationInvoker = OperationInvoker$.OperationInvoker;

/**
 * Operation invoker - provided by the process-manager capability.
 * @category Capability
 */
export const OperationInvoker = Capability$.makeSingleton<OperationInvoker>()(
  'org.dxos.app-framework.capability.operationInvoker',
);

export type UndoRegistry = UndoRegistry$.UndoRegistry;

/**
 * Undo registry - provided by ProcessManagerPlugin.
 * @category Capability
 */
export const UndoRegistry = Capability$.makeSingleton<UndoRegistry>()('org.dxos.app-framework.capability.undoRegistry');

export type HistoryTracker = HistoryTracker$.HistoryTracker;

/**
 * History tracker - provided by ProcessManagerPlugin.
 * @category Capability
 */
export const HistoryTracker = Capability$.makeSingleton<HistoryTracker>()(
  'org.dxos.app-framework.capability.historyTracker',
);

//
// Atom Capability Helpers
//

/**
 * Get the current value of an atom capability.
 * @example const settings = yield* Capabilities.getAtomValue(CommentCapabilities.Settings);
 */
export const getAtomValue = <T>(
  atomCapability: Capability$.InterfaceDef<Atom.Atom<T>>,
): Effect.Effect<T, Error, Capability$.Service> =>
  Effect.gen(function* () {
    const registry = yield* Capability$.get(AtomRegistry);
    const atom = yield* Capability$.get(atomCapability);
    return registry.get(atom);
  });

/**
 * Get the current value of an atom capability, or `Option.none()` when either the registry or the
 * atom itself is uncontributed.
 *
 * For operations that run on both the app and a headless host (the edge operation-service, `dx mcp
 * serve`): those hosts have a capability manager but activate no UI plugins, so {@link getAtomValue}
 * fails on capabilities like `Layout` that only the app contributes.
 *
 * @example const layout = yield* Capabilities.getAtomValueOption(AppCapabilities.Layout);
 */
export const getAtomValueOption = <T>(
  atomCapability: Capability$.InterfaceDef<Atom.Atom<T>>,
): Effect.Effect<Option.Option<T>, never, Capability$.Service> =>
  Effect.gen(function* () {
    const registry = yield* Capability$.getOption(AtomRegistry);
    const atom = yield* Capability$.getOption(atomCapability);
    return Option.map(Option.all([registry, atom]), ([registry, atom]) => registry.get(atom));
  });

/**
 * Update an atom capability value (requires writable atom).
 * @example yield* Capabilities.updateAtomValue(CommentCapabilities.Settings, (s) => ({ ...s, foo: true }));
 */
export const updateAtomValue = <T>(
  atomCapability: Capability$.InterfaceDef<Atom.Writable<T>>,
  fn: (current: T) => T,
): Effect.Effect<void, Error, Capability$.Service> =>
  Effect.gen(function* () {
    const registry = yield* Capability$.get(AtomRegistry);
    const atom = yield* Capability$.get(atomCapability);
    registry.set(atom, fn(registry.get(atom)));
  });

/**
 * Subscribe to an atom capability.
 * @example const unsubscribe = yield* Capabilities.subscribeAtom(CommentCapabilities.Settings, (value) => ...);
 */
export const subscribeAtom = <T>(
  atomCapability: Capability$.InterfaceDef<Atom.Atom<T>>,
  callback: (value: T) => void,
): Effect.Effect<() => void, Error, Capability$.Service> =>
  Effect.gen(function* () {
    const registry = yield* Capability$.get(AtomRegistry);
    const atom = yield* Capability$.get(atomCapability);
    return registry.subscribe(atom, () => callback(registry.get(atom)));
  });
