//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import * as Atom from 'effect/reactivity/Atom';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';
import * as Tracer from 'effect/Tracer';

import {
  LayerStack,
  ProcessManager,
  ProcessOperationInvoker,
  RemoteOperationInvoker,
  RemoteProcessManager,
  RemoteTraceMonitor,
  UnifiedProcessManager,
  Verifier,
} from '@dxos/compute-runtime';
import * as MachineService from '@dxos/compute/MachineService';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trace from '@dxos/compute/Trace';
import { Database } from '@dxos/echo';
import * as OtelTracer from '@dxos/effect/OtelTracer';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';
// Explicit import so the emitted `.d.ts` references the package via its public
// alias instead of a relative `node_modules` path (TS2883).
import { OperationInvoker } from '@dxos/operation';

import * as HostMachine from '#host-machine';

import { Capabilities } from '../common/index.ts';
import { Capability, Plugin } from '../core/index.ts';
import { layerIdb } from './idb-key-value-store.ts';

//
// Capability Module
//
// Hosts the {@link ProcessManager} runtime for the plugin system.
//
// Workflow:
// 1. Requires {@link Capabilities.ServiceProvider} and {@link Capabilities.OperationHandler}
//    contributions from dependency-mode modules.
// 2. Collects all contributed {@link Service.AnyProvider}s and builds a
//    {@link LayerStack} whose {@link ServiceBroker} drives process-scoped
//    service resolution; specs contributed later are added to the live stack.
//    The broker also searches and resolves through every contributed
//    {@link Capabilities.ServiceRegistry}, read live.
// 3. Wires a reactive {@link OperationHandlerSet} that tracks
//    {@link Capabilities.OperationHandler} contributions and invalidates its
//    cached merge when new handlers register.
// 4. Composes the fixed runtime requirements (capability/plugin managers,
//    service broker, operation invoker, process manager) into a single
//    {@link Layer} and builds a {@link ManagedRuntime} from it.
// 5. Exposes a disposable-less wrapper as {@link Capabilities.ProcessManagerRuntime}
//    (the plugin system manages its lifecycle).
//

/**
 * Trace sink over the LIVE contribution list, so a sink contributed after the runtime was built (an
 * on-demand module, like plugin-progress's adapter) still observes writes. Instances are cached per
 * factory, since a sink may hold state across writes and must not be rebuilt underneath itself.
 */
export const makeDynamicTraceSink = (
  getFactories: () => readonly Capabilities.TraceSinkFactory[],
  resolver: ServiceBroker.ServiceBroker,
): Trace.Sink => {
  const instances = new Map<Capabilities.TraceSinkFactory, Trace.Sink>();
  const resolve = (): Trace.Sink[] => {
    const sinks: Trace.Sink[] = [];
    for (const factory of getFactories()) {
      const existing = instances.get(factory);
      if (existing) {
        sinks.push(existing);
        continue;
      }
      try {
        const sink = factory({ resolver });
        instances.set(factory, sink);
        sinks.push(sink);
      } catch (err) {
        // One factory that cannot build must not cost the sinks behind it their messages.
        log.warn('trace sink factory failed', { err });
      }
    }
    return sinks;
  };

  // `mergeSinks` per write, for its guarantee that one throwing sink cannot break the chain.
  return { write: (message) => Trace.mergeSinks(resolve()).write(message) };
};

/**
 * The application's one {@link Process.ManagerService}, as built by the stack. Every built-in and plugin
 * consumer sees the same manager, so a host's remote manager (e.g. EDGE) reaches the app's invoker too.
 */
const ProcessManagerSpec = Service.provide(Process.ManagerService, {
  lifecycle: 'application',
  requires: [
    ProcessManager.ProcessManagerService,
    RemoteProcessManager.Service,
    RemoteTraceMonitor.Service,
    Registry.AtomRegistry,
  ],
  make: () => UnifiedProcessManager.layer,
});

/**
 * The machines each compute process can run commands on: this platform's host, where it can start processes, then
 * every contributed {@link Capabilities.MachineProvider}. Read per process, so a provider contributed after boot is seen
 * by the next process; per process, so whatever one spawns on the host ends with it.
 */
const MachineServiceSpec = Service.provide(MachineService.MachineService, {
  lifecycle: 'process',
  requires: [Capability.Service],
  make: () =>
    Layer.unwrap(
      Effect.map(Capability.Service, (capabilities) =>
        MachineService.layer([
          ...(HostMachine.provider ? [HostMachine.provider] : []),
          ...capabilities.getAll(Capabilities.MachineProvider),
        ]),
      ),
    ),
});

/**
 * A {@link Process.Manager} that is the stack's {@link Process.ManagerService}, resolved on first use: building it
 * resolves the host's remote manager, which may need services (the client) that are not ready at activation.
 * The process tree reads empty until then.
 */
export const fromStack = (
  resolver: ServiceBroker.ServiceBroker,
  scope: Scope.Scope,
  registry: Registry.AtomRegistry,
): Process.Manager => {
  const resolvedAtom = Atom.make<Process.Manager | undefined>(undefined).pipe(Atom.keepAlive);
  const manager: Effect.Effect<Process.Manager> = Effect.suspend(() => {
    const resolved = registry.get(resolvedAtom);
    return resolved !== undefined
      ? Effect.succeed(resolved)
      : resolver.resolve(Process.ManagerService, {}).pipe(
          Scope.provide(scope),
          Effect.tap((stackManager) => Effect.sync(() => registry.set(resolvedAtom, stackManager))),
          // The framework's own spec provides it, so a failure here is a broken stack, not a missing plugin.
          Effect.orDie,
        );
  });

  return {
    current: Effect.flatMap(manager, (stackManager) => stackManager.current),
    processTree: Effect.flatMap(manager, (stackManager) => stackManager.processTree),
    processTreeAtom: Atom.make((get) => {
      const stackManager = get(resolvedAtom);
      return stackManager === undefined ? [] : get(stackManager.processTreeAtom);
    }),
    list: (filter) => Effect.flatMap(manager, (stackManager) => stackManager.list(filter)),
    subscribeToTraceMessages: (filter) =>
      Stream.unwrap(Effect.map(manager, (stackManager) => stackManager.subscribeToTraceMessages(filter))),
    spawn: (definition, options) => Effect.flatMap(manager, (stackManager) => stackManager.spawn(definition, options)),
    handles: (options) => Effect.flatMap(manager, (stackManager) => stackManager.handles(options)),
    attach: (pid, options) => Effect.flatMap(manager, (stackManager) => stackManager.attach(pid, options)),
    grant: (pid, grants) => Effect.flatMap(manager, (stackManager) => stackManager.grant(pid, grants)),
  };
};

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const capabilityManager = yield* Capability.Service;
    const pluginManager = yield* Plugin.Service;
    const atomRegistry = yield* Capabilities.AtomRegistry;

    const providerContributions = yield* Capabilities.ServiceProvider;
    const traceSinkContributions = yield* Capabilities.TraceSink;
    const operationHandlerContributions = yield* Capabilities.OperationHandler;
    const remoteTraceMonitorContributions = yield* Capabilities.RemoteTraceMonitor;
    const registryContributions = yield* Capabilities.ServiceRegistry;
    // Startup soft-ordering makes same-pass providers visible here; specs contributed later (a
    // plugin enabled after boot) join the live stack through the subscription below.
    const providers = providerContributions.get();
    // Optional swarm-backed remote trace source (DX-1125); first contribution wins, else empty.
    const remoteTraceMonitors = remoteTraceMonitorContributions.get();

    log.info('setup process manager', { traceSinks: traceSinkContributions.get().length });

    // Forward reference to `ProcessManager.ProcessManagerService`. The runtime
    // that owns the manager depends transitively on `ServiceBroker` (which is
    // built from the `LayerStack` below), so we cannot materialise it before
    // the stack exists. Instead we publish the manager into this holder as
    // soon as the runtime is built, and its provider reads it lazily via
    // `Layer.effect` — slice init only runs once a process actually triggers
    // service resolution, by which point the holder is populated.
    let processManagerHolder: ProcessManager.Manager | undefined;

    // Operations declaring `services: [Capability.Service]` (and friends) resolve them through the
    // ServiceBroker, which sees only the stack, so the framework's own services are ambient in it.
    const ambient = Context.make(Capability.Service, capabilityManager).pipe(
      Context.add(Plugin.Service, pluginManager),
      Context.add(Registry.AtomRegistry, atomRegistry),
    );
    const processManagerProvider = Service.provide(ProcessManager.ProcessManagerService, {
      lifecycle: 'application',
      make: () =>
        Layer.effect(
          ProcessManager.ProcessManagerService,
          Effect.sync(() => {
            invariant(
              processManagerHolder,
              'ProcessManagerService accessed before the process-manager runtime was initialised',
            );
            return processManagerHolder;
          }),
        ),
    });

    // Fallbacks for a host with no remote runtime; a plugin spec providing any of these tags (e.g. EDGE's) wins.
    const fallbacks = Effect.runSync(
      Effect.gen(function* () {
        const remoteProcessManager = yield* RemoteProcessManager.Service;
        const remoteOperationInvoker = yield* RemoteOperationInvoker.Service;
        const remoteTraceMonitor = yield* RemoteTraceMonitor.Service;
        return Context.make(RemoteProcessManager.Service, remoteProcessManager).pipe(
          Context.add(RemoteOperationInvoker.Service, remoteOperationInvoker),
          Context.add(RemoteTraceMonitor.Service, remoteTraceMonitor),
        );
      }).pipe(
        Effect.provide(
          Layer.mergeAll(
            RemoteProcessManager.layerNoop,
            RemoteOperationInvoker.layerNoop,
            // Remote ephemeral trace (DX-1125): the first contributed swarm-backed monitor, else no-op.
            remoteTraceMonitors.length > 0
              ? Layer.succeed(RemoteTraceMonitor.Service, remoteTraceMonitors[0])
              : RemoteTraceMonitor.layerNoop,
          ),
        ),
        Effect.provideService(Registry.AtomRegistry, atomRegistry),
      ),
    );

    const layerStack = new LayerStack.LayerStack({
      layers: [processManagerProvider, ProcessManagerSpec, MachineServiceSpec, ...providers],
      services: Context.merge(fallbacks, ambient),
    });
    // Registries are read per request, so one a plugin contributes after boot is searched without a rebuild.
    const serviceBroker = ServiceBroker.compose(
      layerStack.getServiceBroker(),
      ServiceBroker.fromRegistries(() => registryContributions.get()),
    );

    // The stack extends built slices in place, so admitting a late spec costs no live service.
    const rejectedProviders = new WeakSet<Service.AnyProvider>();
    const admitProviders = (added: readonly Service.AnyProvider[]) => {
      const candidates = added.filter((provider) => !rejectedProviders.has(provider));
      try {
        layerStack.addLayers(candidates);
      } catch {
        // Admitted one at a time so a single bad spec does not keep the others out.
        for (const provider of candidates) {
          try {
            layerStack.addLayers([provider]);
          } catch (err) {
            rejectedProviders.add(provider);
            log.error('service provider rejected', { id: provider.id, provides: provider.tag.key, err });
          }
        }
      }
    };
    const cancelProviderWatch = atomRegistry.subscribe(providerContributions.atom, admitProviders);
    yield* Effect.addFinalizer(() => Effect.sync(cancelProviderWatch));
    // Covers a contribution landing between the snapshot above and the subscription.
    admitProviders(providerContributions.get());

    // Handler sets register eagerly at startup (keyed sets defer only handler BODIES), so the
    // reactive view over contributions is complete at boot — no demand pull on a miss.
    const handlerSet = OperationHandlerSet.reactive(atomRegistry, operationHandlerContributions.atom);

    const mergedTraceSink = makeDynamicTraceSink(() => traceSinkContributions.get(), serviceBroker);

    // Base services required by ProcessManager and the operation invoker.
    // Sensible defaults are provided here; plugins that want alternative
    // implementations (e.g. persistent KV store) can contribute their own providers
    // against the ServiceBroker.
    const baseLayer = Layer.mergeAll(
      Layer.succeed(Capability.Service, capabilityManager),
      Layer.succeed(Plugin.Service, pluginManager),
      Layer.succeed(Registry.AtomRegistry, atomRegistry),
      Layer.succeed(ServiceBroker.ServiceBroker, serviceBroker),
      OperationHandlerSet.provide(handlerSet),
      layerIdb,
      Layer.succeed(Trace.TraceSink, mergedTraceSink),
      // Over the OTel global provider, a proxy that no-ops until one is registered, so this is
      // installed whether or not observability exists.
      Layer.succeed(Tracer.Tracer, OtelTracer.makeGlobal('@dxos/app-framework/process-manager')),
    );

    const processManagerLayer = ProcessManager.layer({ runtimeName: Trace.CommonRuntimeName.local })
      .pipe(Layer.provide(Verifier.layer()))
      .pipe(Layer.provide(baseLayer));
    // Holds the stack's application slice that the manager resolves from, for the module's lifetime.
    const stackScope = yield* Scope.make();
    yield* Effect.addFinalizer(() => Scope.close(stackScope, Exit.void));
    const unifiedProcessManager = fromStack(serviceBroker, stackScope, atomRegistry);
    const unifiedProcessManagerLayer = Layer.succeed(Process.ManagerService, unifiedProcessManager);
    // The stack's remote invoker, resolved per call for the same reason as the manager: it may need the client.
    const remoteOperationInvoker: RemoteOperationInvoker.Invoker = {
      invoke: (ctx, deployedId, input, options) =>
        serviceBroker.resolve(RemoteOperationInvoker.Service, {}).pipe(
          Scope.provide(stackScope),
          Effect.orDie,
          Effect.flatMap((remote) => remote.invoke(ctx, deployedId, input, options)),
        ),
    };
    const operationInvokerLayer = ProcessOperationInvoker.layer.pipe(
      // Operations invoked through the app's own invoker are the person's actions, from a menu, dialog or shortcut.
      Layer.provide(
        Layer.mergeAll(
          unifiedProcessManagerLayer,
          baseLayer,
          Layer.succeed(Database.Origin, 'user'),
          Layer.succeed(RemoteOperationInvoker.Service, remoteOperationInvoker),
        ),
      ),
    );

    const runtimeLayer = Layer.mergeAll(
      baseLayer,
      processManagerLayer,
      operationInvokerLayer,
      unifiedProcessManagerLayer,
    );

    const managedRuntime = ManagedRuntime.make(runtimeLayer as Layer.Layer<any, any, never>);

    // The module scope closes on deactivation/shutdown: dispose the runtime, then tear
    // down the stack's keep-alive slices.
    yield* Effect.addFinalizer(() =>
      Effect.promise(() => managedRuntime.dispose()).pipe(Effect.andThen(layerStack.destroy())),
    );

    const processManagerRuntime: Capabilities.ProcessManagerRuntime = {
      runPromise: (effect, options) => managedRuntime.runPromise(effect as Effect.Effect<any, any, any>, options),
      runPromiseExit: (effect, options) =>
        managedRuntime.runPromiseExit(effect as Effect.Effect<any, any, any>, options),
      runFork: (effect, options) => managedRuntime.runFork(effect as Effect.Effect<any, any, any>, options),
      runSync: (effect) => managedRuntime.runSync(effect as Effect.Effect<any, any, any>),
    };

    // Publish the manager into the ambient-layer holder so that
    // `ProcessManager.ProcessManagerService` becomes resolvable through the
    // LayerStack alongside the other framework-supplied services.
    processManagerHolder = managedRuntime.runSync(
      Effect.flatMap(ProcessManager.ProcessManagerService, Effect.succeed) as Effect.Effect<
        ProcessManager.Manager,
        never,
        never
      >,
    );

    // Resolved in the background rather than on first spawn, so a view that only reads the tree still fills in;
    // after the holder above, which the stack's manager is built over.
    managedRuntime.runFork(unifiedProcessManager.processTree);

    // Eagerly extract the operation invoker built by ProcessOperationInvoker.layer, via its own tag so the
    // contributed value carries the full OperationInvoker interface (`invocations`, `pendingFollowups`,
    // `awaitFollowups`, `_invokeCore`) that HistoryTracker requires.
    const operationInvoker: OperationInvoker.OperationInvoker = managedRuntime.runSync(
      Effect.flatMap(ProcessOperationInvoker.Service, Effect.succeed) as Effect.Effect<
        ProcessOperationInvoker.ProcessOperationInvoker,
        never,
        never
      >,
    );

    return [
      Capability.contribute(Capabilities.ProcessManagerRuntime, processManagerRuntime),
      Capability.contribute(Capabilities.ServiceBroker, serviceBroker),
      Capability.contribute(Capabilities.ProcessManager, unifiedProcessManager),
      Capability.contribute(Capabilities.OperationInvoker, operationInvoker),
      Capability.contribute(Capabilities.OperationHandlers, handlerSet),
    ];
  }),
);
