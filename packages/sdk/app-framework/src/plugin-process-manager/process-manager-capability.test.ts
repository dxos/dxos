//
// Copyright 2026 DXOS.org
//

import { describe, expect, it, test } from '@effect/vitest';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';

import { RemoteOperationInvoker, RemoteProcessManager } from '@dxos/compute-runtime';
import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import * as Trace from '@dxos/compute/Trace';
import { Obj } from '@dxos/echo';
import { DXN, SpaceId } from '@dxos/keys';
import { type LogConfig, type LogEntry, LogLevel, log } from '@dxos/log';

import { ActivationEvents, Capabilities } from '../common/index.ts';
import { ActivationEvent, Capability, Plugin, PluginManager } from '../core/index.ts';
import { makeDynamicTraceSink } from './process-manager-capability.ts';
import * as ProcessManagerPlugin from './ProcessManagerPlugin.ts';

const LateEvent = ActivationEvent.make('org.dxos.test.lateLayerSpec');

class TestService extends Context.Service<TestService, { value: string }>()('org.dxos.test.lateService') {}
class ProbeService extends Context.Service<ProbeService, { value: string }>()('org.dxos.test.probeService') {}

const lateMeta = Plugin.makeMeta({ key: DXN.make('org.dxos.test.lateLayerSpec'), name: 'Late LayerSpec' });

const LateSinkEvent = ActivationEvent.make('org.dxos.test.lateTraceSink');
const lateSinkMeta = Plugin.makeMeta({ key: DXN.make('org.dxos.test.lateTraceSink'), name: 'Late TraceSink' });

class OtherService extends Context.Service<OtherService, { value: string }>()('org.dxos.test.otherService') {}

const otherMeta = Plugin.makeMeta({ key: DXN.make('org.dxos.test.otherLayerSpec'), name: 'Other LayerSpec' });

/** A manager hosting the process manager, with the framework capabilities a host contributes itself. */
const makeManager = (opts: { plugins: Plugin.Plugin[]; enabled: string[] }) => {
  const manager = PluginManager.make({
    pluginLoader: () => Effect.die(new Error('not implemented')),
    plugins: [ProcessManagerPlugin.make(), ...opts.plugins],
    enabled: opts.enabled,
  });
  manager.capabilities.contribute({
    interface: Capabilities.PluginManager,
    implementation: manager,
    module: 'org.dxos.app-framework.plugin-manager',
  });
  manager.capabilities.contribute({
    interface: Capabilities.AtomRegistry,
    implementation: manager.registry,
    module: 'org.dxos.app-framework.atom-registry',
  });
  return manager;
};

const resolveWith = <S>(manager: PluginManager.PluginManager, tag: Context.Key<any, S>) =>
  Effect.gen(function* () {
    const resolver = yield* manager.capabilities.waitFor(Capabilities.ServiceBroker);
    return yield* Effect.scoped(resolver.resolve(tag, {}));
  });

const captureErrors = () => {
  const errors: LogEntry[] = [];
  const remove = log.addProcessor((_config: LogConfig, entry: LogEntry) => {
    if (entry.level === LogLevel.ERROR) {
      errors.push(entry);
    }
  });
  return { errors, remove };
};

describe('process manager late providers', () => {
  it.effect('resolves a provider contributed after the runtime was built', () =>
    Effect.gen(function* () {
      const { errors, remove } = captureErrors();
      let builds = 0;

      // Gated on a runtime event rather than Startup, so it contributes AFTER the stack was built.
      const Late = Plugin.make(
        Plugin.define(lateMeta).pipe(
          Plugin.addModule({
            id: 'late-layer-spec',
            activatesOn: LateEvent,
            provides: [Capabilities.ServiceProvider],
            activate: () =>
              Effect.succeed([
                Capability.contribute(
                  Capabilities.ServiceProvider,
                  Service.provide(TestService, {
                    lifecycle: 'application',
                    make: () =>
                      Layer.sync(TestService, () => {
                        builds++;
                        return { value: 'late' };
                      }),
                  }),
                ),
              ]),
          }),
        ),
      );

      const manager = makeManager({ plugins: [Late()], enabled: [lateMeta.profile.key] });
      yield* manager.activate(ActivationEvents.Startup);

      // Builds the application slice before the late spec exists.
      const before = yield* resolveWith(manager, Capability.Service);
      const missing = yield* Effect.exit(resolveWith(manager, TestService));
      expect(missing._tag).toBe('Failure');

      yield* manager.activate(LateEvent);

      expect(yield* resolveWith(manager, TestService)).toEqual({ value: 'late' });
      expect(yield* resolveWith(manager, TestService)).toEqual({ value: 'late' });
      expect(builds).toBe(1);
      // Services the slice held before the late spec arrived are the same instances afterwards.
      expect(yield* resolveWith(manager, Capability.Service)).toBe(before);
      expect(errors).toHaveLength(0);

      remove();
    }),
  );

  it.effect('makes the services of a plugin enabled after boot available without a reload', () =>
    Effect.gen(function* () {
      const { errors, remove } = captureErrors();

      // Same gating as `AppCapability.serviceProvider`, on a plugin that is only enabled once the app runs.
      const Other = Plugin.make(
        Plugin.define(otherMeta).pipe(
          Plugin.addModule({
            id: 'other-layer-spec',
            activatesOn: ActivationEvents.Startup,
            provides: [Capabilities.ServiceProvider],
            activate: () =>
              Effect.succeed([
                Capability.contribute(
                  Capabilities.ServiceProvider,
                  // Requires a framework service, as plugin-sandbox's RepositoryService spec does.
                  Service.provide(OtherService, {
                    lifecycle: 'application',
                    requires: [Capability.Service],
                    make: () =>
                      Layer.effect(
                        OtherService,
                        Effect.map(Capability.Service, () => ({ value: 'enabled' })),
                      ),
                  }),
                ),
              ]),
          }),
        ),
      );

      const manager = makeManager({ plugins: [Other()], enabled: [] });
      yield* manager.activate(ActivationEvents.Startup);
      yield* resolveWith(manager, Capability.Service);
      expect((yield* Effect.exit(resolveWith(manager, OtherService)))._tag).toBe('Failure');

      yield* manager.enable(otherMeta.profile.key);

      expect(yield* resolveWith(manager, OtherService)).toEqual({ value: 'enabled' });
      expect(errors).toHaveLength(0);

      remove();
    }),
  );

  it.effect('rejects a late provider that closes a cycle and keeps admitting the others', () =>
    Effect.gen(function* () {
      const { errors, remove } = captureErrors();

      const Late = Plugin.make(
        Plugin.define(lateMeta).pipe(
          Plugin.addModule({
            id: 'late-layer-spec',
            activatesOn: LateEvent,
            provides: [Capabilities.ServiceProvider],
            activate: () =>
              Effect.succeed([
                Capability.contribute(
                  Capabilities.ServiceProvider,
                  Service.provide(TestService, {
                    lifecycle: 'application',
                    requires: [OtherService],
                    make: () => Layer.succeed(TestService, { value: 'cyclic' }),
                  }),
                ),
                Capability.contribute(
                  Capabilities.ServiceProvider,
                  Service.provide(OtherService, {
                    lifecycle: 'application',
                    requires: [TestService],
                    make: () => Layer.succeed(OtherService, { value: 'cyclic' }),
                  }),
                ),
              ]),
          }),
        ),
      );
      const Other = Plugin.make(
        Plugin.define(otherMeta).pipe(
          Plugin.addModule({
            id: 'other-layer-spec',
            activatesOn: LateEvent,
            provides: [Capabilities.ServiceProvider],
            activate: () =>
              Effect.succeed([
                Capability.contribute(
                  Capabilities.ServiceProvider,
                  Service.provide(ProbeService, {
                    lifecycle: 'application',
                    make: () => Layer.succeed(ProbeService, { value: 'fine' }),
                  }),
                ),
              ]),
          }),
        ),
      );

      const manager = makeManager({
        plugins: [Late(), Other()],
        enabled: [lateMeta.profile.key, otherMeta.profile.key],
      });
      yield* manager.activate(ActivationEvents.Startup);
      const before = yield* resolveWith(manager, Capability.Service);

      yield* manager.activate(LateEvent);

      expect(yield* resolveWith(manager, ProbeService)).toEqual({ value: 'fine' });
      expect(yield* resolveWith(manager, Capability.Service)).toBe(before);
      // The second cyclic spec is the one that closes the cycle; the first is admitted on its own.
      const rejected = errors.filter((entry) => String(entry.message).includes('service provider rejected'));
      expect(rejected).toHaveLength(1);

      remove();
    }),
  );
});

const registriesMeta = Plugin.makeMeta({ key: DXN.make('org.dxos.test.registries'), name: 'Registries' });
const LateRegistryEvent = ActivationEvent.make('org.dxos.test.lateRegistry');

/** A registry of one listing, recording the space each resolution was made for. */
const makeRegistry = (id: string, spaces: (SpaceId | undefined)[]): ServiceRegistry.ServiceRegistry => {
  const info = ServiceRegistry.listing({
    registry: id,
    name: 'weather',
    methods: ['forecast'],
    metadata: { title: `Weather from ${id}`, description: 'Daily forecast.', source: id },
  });
  return {
    id,
    name: id,
    size: Effect.succeed({ count: 1, exact: true }),
    search: (request) =>
      Effect.succeed(
        (request.key === undefined || request.key === info.key) &&
          ServiceRegistry.matches(request.text, [info.key, 'weather'])
          ? [info]
          : [],
      ),
    resolve: (listing, context) =>
      Effect.sync(() => {
        spaces.push(context.space);
        return ServiceRegistry.client(listing, () => Effect.succeed(`sunny, from ${id}`));
      }),
  };
};

describe('service registries', () => {
  it.effect('searches every contributed registry, a late one included, and resolves under the bound space', () =>
    Effect.gen(function* () {
      const spaces: (SpaceId | undefined)[] = [];
      const Registries = Plugin.make(
        Plugin.define(registriesMeta).pipe(
          Plugin.addModule({
            id: 'boot-registry',
            activatesOn: ActivationEvents.Startup,
            provides: [Capabilities.ServiceRegistry],
            activate: () =>
              Effect.succeed([Capability.contribute(Capabilities.ServiceRegistry, makeRegistry('boot.test', spaces))]),
          }),
          Plugin.addModule({
            id: 'late-registry',
            activatesOn: LateRegistryEvent,
            provides: [Capabilities.ServiceRegistry],
            activate: () =>
              Effect.succeed([Capability.contribute(Capabilities.ServiceRegistry, makeRegistry('late.test', spaces))]),
          }),
        ),
      );
      const manager = makeManager({ plugins: [Registries()], enabled: [registriesMeta.profile.key] });
      yield* manager.activate(ActivationEvents.Startup);
      const space = SpaceId.random();
      const broker = ServiceBroker.bind(yield* manager.capabilities.waitFor(Capabilities.ServiceBroker), { space });
      const searchKeys = Effect.map(
        ServiceBroker.search({ text: 'weather' }).pipe(Effect.provideService(ServiceBroker.ServiceBroker, broker)),
        (found) => found.services.map(({ key }) => key),
      );

      expect(yield* searchKeys).toEqual(['boot.test/weather']);
      yield* manager.activate(LateRegistryEvent);
      expect(yield* searchKeys).toEqual(['boot.test/weather', 'late.test/weather']);

      const answers = yield* Effect.gen(function* () {
        const [boot] = yield* ServiceBroker.query('boot.test/weather');
        const [late] = yield* ServiceBroker.query('late.test/weather');
        return [yield* (yield* boot).forecast(null), yield* (yield* late).forecast(null)];
      }).pipe(Effect.provideService(ServiceBroker.ServiceBroker, broker), Effect.scoped);
      expect(answers).toEqual(['sunny, from boot.test', 'sunny, from late.test']);
      expect(spaces).toEqual([space, space]);
    }),
  );
});

const machinesMeta = Plugin.makeMeta({ key: DXN.make('org.dxos.test.machines'), name: 'Machines' });

describe('machine service', () => {
  it.effect("serves this platform's host and the machines plugins contribute, to each process", () =>
    Effect.gen(function* () {
      const sandbox: MachineService.MachineInfo = {
        provider: MachineService.SANDBOX_PROVIDER,
        id: 'sandbox-1',
        location: 'remote',
        isolated: true,
      };
      const Machines = Plugin.make(
        Plugin.define(machinesMeta).pipe(
          Plugin.addModule({
            id: 'machines',
            activatesOn: ActivationEvents.Startup,
            provides: [Capabilities.MachineProvider],
            activate: () =>
              Effect.succeed([
                Capability.contribute(
                  Capabilities.MachineProvider,
                  Effect.succeed({
                    id: MachineService.SANDBOX_PROVIDER,
                    list: () => Effect.succeed([sandbox]),
                    get: () => Effect.die('unused'),
                  }),
                ),
              ]),
          }),
        ),
      );
      const manager = makeManager({ plugins: [Machines()], enabled: [machinesMeta.profile.key] });
      yield* manager.activate(ActivationEvents.Startup);
      const resolver = yield* manager.capabilities.waitFor(Capabilities.ServiceBroker);
      const machines = yield* Effect.scoped(
        Effect.gen(function* () {
          const service = yield* resolver.resolve(MachineService.MachineService, { process: Process.ID.make('p-1') });
          return yield* service.list();
        }),
      );
      // Under node the platform host is this process's machine, listed ahead of what plugins contribute.
      expect(machines.map(({ provider, id }) => `${provider}/${id}`)).toEqual(['host/host', 'sandbox/sandbox-1']);
    }),
  );
});

describe('dynamic trace sink', () => {
  const message = Obj.make(Trace.Message, {
    meta: { runtimeName: Trace.CommonRuntimeName.local },
    isEphemeral: true,
    events: [{ type: 'status.update', timestamp: 0, data: { progress: { key: 'test#dynamic' } } }],
  });

  test('delivers to a sink contributed after the first write', ({ expect }) => {
    const early: string[] = [];
    const late: string[] = [];
    const factories: Capabilities.TraceSinkFactory[] = [() => ({ write: () => early.push('early') })];
    const sink = makeDynamicTraceSink(() => factories, ServiceBroker.empty);

    sink.write(message);
    expect([early.length, late.length]).toEqual([1, 0]);

    // plugin-progress's sink lands here — after the runtime was built. A snapshot would drop it, and
    // every operation's progress would silently never reach the UI.
    factories.push(() => ({ write: () => late.push('late') }));
    sink.write(message);
    expect([early.length, late.length]).toEqual([2, 1]);
  });

  test('builds each sink once, so per-sink state survives across writes', ({ expect }) => {
    let built = 0;
    const factories: Capabilities.TraceSinkFactory[] = [
      () => {
        built += 1;
        return { write: () => {} };
      },
    ];
    const sink = makeDynamicTraceSink(() => factories, ServiceBroker.empty);
    sink.write(message);
    sink.write(message);
    expect(built).toBe(1);
  });

  test('one throwing sink does not stop the next', ({ expect }) => {
    const reached: string[] = [];
    const factories: Capabilities.TraceSinkFactory[] = [
      () => ({
        write: () => {
          throw new Error('sink failed');
        },
      }),
      () => ({ write: () => reached.push('second') }),
    ];
    makeDynamicTraceSink(() => factories, ServiceBroker.empty).write(message);
    expect(reached).toEqual(['second']);
  });
});

describe('one process manager', () => {
  const remoteMeta = Plugin.makeMeta({ key: DXN.make('org.dxos.test.remoteRuntime'), name: 'Remote runtime' });
  const edge = { location: { kind: 'edge', space: SpaceId.random() } } as const;

  /** A plugin contributing a remote manager whose `list` records the spaces it was asked about, as EDGE's does. */
  const RemoteRuntime = (listed: string[]) =>
    Plugin.make(
      Plugin.define(remoteMeta).pipe(
        Plugin.addModule({
          id: 'remote-process-manager',
          activatesOn: ActivationEvents.Startup,
          provides: [Capabilities.ServiceProvider],
          activate: () =>
            Effect.succeed([
              Capability.contribute(
                Capabilities.ServiceProvider,
                Service.provide(RemoteProcessManager.Service, {
                  lifecycle: 'application',
                  requires: [Registry.AtomRegistry],
                  make: () =>
                    Layer.effect(
                      RemoteProcessManager.Service,
                      Effect.gen(function* () {
                        const noop = yield* RemoteProcessManager.Service;
                        return {
                          ...noop,
                          list: ({ spaceId }: RemoteProcessManager.ListOptions) =>
                            Effect.sync(() => {
                              listed.push(spaceId);
                              return [];
                            }),
                        };
                      }),
                    ).pipe(Layer.provide(RemoteProcessManager.layerNoop)),
                }),
              ),
            ]),
        }),
      ),
    );

  it.effect("sends the app's edge control to the remote manager a plugin contributes", () =>
    Effect.gen(function* () {
      const listed: string[] = [];
      const manager = makeManager({ plugins: [RemoteRuntime(listed)()], enabled: [remoteMeta.profile.key] });
      yield* manager.activate(ActivationEvents.Startup);

      // The app's manager and the stack's (the one `AgentService` resolves) are the same one.
      const appManager = yield* manager.capabilities.waitFor(Capabilities.ProcessManager);
      const stackManager = yield* resolveWith(manager, Process.ManagerService);
      yield* appManager.handles(edge);
      yield* stackManager.handles(edge);
      expect(listed).toEqual([edge.location.space, edge.location.space]);
    }),
  );

  const Double = Operation.make({
    meta: { key: DXN.make('com.example.operation.test.double'), name: 'Double' },
    input: Schema.Struct({ value: Schema.Number }),
    output: Schema.Number,
  });

  /** A plugin contributing a remote operation invoker that doubles `value`, recording each call, as EDGE's route would. */
  const RemoteOperations = (calls: Array<{ deployedId: string; input: unknown; spaceId?: SpaceId }>) =>
    Plugin.make(
      Plugin.define(remoteMeta).pipe(
        Plugin.addModule({
          id: 'remote-operation-invoker',
          activatesOn: ActivationEvents.Startup,
          provides: [Capabilities.ServiceProvider],
          activate: () =>
            Effect.succeed([
              Capability.contribute(
                Capabilities.ServiceProvider,
                Service.provide(RemoteOperationInvoker.Service, {
                  lifecycle: 'application',
                  make: () =>
                    Layer.succeed(RemoteOperationInvoker.Service, {
                      invoke: (_ctx, deployedId, input, options) =>
                        Effect.sync(() => {
                          calls.push({ deployedId, input, ...(options?.spaceId ? { spaceId: options.spaceId } : {}) });
                          return Schema.decodeUnknownSync(Double.input)(input).value * 2;
                        }),
                    }),
                }),
              ),
            ]),
        }),
      ),
    );

  it.effect("runs the app's on:edge invocations as one call to the remote invoker a plugin contributes", () =>
    Effect.gen(function* () {
      const calls: Array<{ deployedId: string; input: unknown; spaceId?: SpaceId }> = [];
      const manager = makeManager({ plugins: [RemoteOperations(calls)()], enabled: [remoteMeta.profile.key] });
      yield* manager.activate(ActivationEvents.Startup);

      const invoker = yield* manager.capabilities.waitFor(Capabilities.OperationInvoker);
      const spaceId = edge.location.space;
      expect(yield* invoker.invoke(Double, { value: 21 }, { on: 'edge', spaceId })).toEqual(42);
      expect(calls).toEqual([{ deployedId: String(Double.meta.key), input: { value: 21 }, spaceId }]);
    }),
  );

  it.effect('refuses an on:edge invocation when no remote runtime is configured', () =>
    Effect.gen(function* () {
      const manager = makeManager({ plugins: [], enabled: [] });
      yield* manager.activate(ActivationEvents.Startup);

      const invoker = yield* manager.capabilities.waitFor(Capabilities.OperationInvoker);
      const exit = yield* Effect.exit(
        invoker.invoke(Double, { value: 1 }, { on: 'edge', spaceId: edge.location.space }),
      );
      expect(Exit.isFailure(exit) && String(Cause.squash(exit.cause))).toContain(
        'No remote operation invoker configured',
      );
    }),
  );

  it.effect('falls back to no remote control without such a plugin, and keeps local control', () =>
    Effect.gen(function* () {
      const manager = makeManager({ plugins: [], enabled: [] });
      yield* manager.activate(ActivationEvents.Startup);

      const appManager = yield* manager.capabilities.waitFor(Capabilities.ProcessManager);
      expect(yield* appManager.handles()).toEqual([]);
      const remote = yield* Effect.exit(appManager.handles(edge));
      expect(Exit.isFailure(remote) && String(Cause.squash(remote.cause))).toContain('offers no process control');
    }),
  );
});
