//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as SqliteDoClient from '@effect/sql-sqlite-do';
import * as Cause from 'effect/Cause';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as HttpServerRequest from 'effect/http/HttpServerRequest';
import * as HttpServerResponse from 'effect/http/HttpServerResponse';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as RpcSerialization from 'effect/rpc/RpcSerialization';
import * as RpcServer from 'effect/rpc/RpcServer';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';

import { FunctionContext, ProcessManager, Verifier } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as SqlService from '@dxos/compute/SqlService';
import * as Trace from '@dxos/compute/Trace';
import { Annotation } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { ServiceContainer, createFunctionContext } from '@dxos/functions-runtime-cloudflare';
import { SpaceId, URI } from '@dxos/keys';
import { log } from '@dxos/log';
import { PluginProtocol } from '@dxos/protocols';

import * as FileStorage from './FileStorage.ts';
import * as HostServices from './HostServices.ts';
import * as InvocationRegistry from './InvocationRegistry.ts';
import type * as PluginActivation from './PluginActivation.ts';
import * as ProcessSettle from './ProcessSettle.ts';
import * as ServiceStack from './ServiceStack.ts';

/** Every key this facet writes beside the process runtime's own records, which it keeps in the same storage. */
const StorageKey = {
  DESCRIPTOR: 'pluginProcess:descriptor',
  EVENTS: 'pluginProcess:events',
  DROPPED: 'pluginProcess:dropped',
  FAILURE: 'pluginProcess:failure',
} as const;

/** Why a process could not be spawned, kept so the facet answers FAILED for it, as the local runtime does, until it is terminated. */
type StartFailure = { readonly error: string; readonly at: number; readonly terminatedAt?: number };

/** Events kept for readers; older ones are dropped and counted, so a cursor behind them reads as truncated. */
const MAX_RETAINED_EVENTS = 512;

/** Rounds `drain({ untilIdle })` runs by default before reporting the process still busy. */
const DEFAULT_DRAIN_ROUNDS = 20;

/**
 * Hosts one process of the bundle's plugin as a Durable Object facet: the process runtime persists to the facet's own
 * storage, and the process gets `SqlService` over the facet's SQLite database, which its supervisor cannot read. A
 * process that declares other services (its space's database, AI, credentials, the registry) gets the same function
 * context an invocation of the plugin's operations gets, from the bundle's `env`, and may invoke those operations.
 *
 * Built once per facet instance by the bundle's `PluginProcess` class; `getActivation` is the host's activation.
 */
export const make = (
  getActivation: () => Promise<PluginActivation.Activation>,
  state: DurableObjectState,
  env: PluginProtocol.Env,
): PluginProtocol.ProcessFacet => {
  const storage = state.storage;
  const tracker = new ProcessSettle.Tracker();
  let registry: Registry.AtomRegistry | undefined;
  let descriptor: PluginProtocol.ProcessDescriptor | undefined;
  let definition: Operation.Durable.Any | undefined;
  let handle: Process.Any | undefined;
  let rpcHandlers: Context.Context<any> | undefined;
  let events: PluginProtocol.HostedProcessEvent[] = [];
  let dropped = 0;
  let nextSeq = 0;
  let initPromise: Promise<void> | undefined;
  let startFailure: StartFailure | undefined;
  /** Holds the process's function context open for the facet's life: the process outlives any one request. */
  let serviceScope: Scope.Closeable | undefined;
  let serviceContext: FunctionContext | undefined;
  /** The function context's data plane, re-read when another plugin's operation the process invoked returns. */
  let serviceContainer: ServiceContainer | undefined;
  /** Aborted when the process is terminated, which ends whatever its services still have in flight. */
  const lifetime = new AbortController();

  const record = (event: PluginProtocol.HostedProcessEvent): void => {
    events.push(event);
    if (events.length > MAX_RETAINED_EVENTS) {
      const overflow = events.length - MAX_RETAINED_EVENTS;
      events.splice(0, overflow);
      dropped += overflow;
    }
  };

  /** Persists the event ring; `submitOutput` is synchronous, so events are buffered and written at each call's end. */
  const flush = () => storage.put({ [StorageKey.EVENTS]: events, [StorageKey.DROPPED]: dropped });

  const recordTrace = (message: Trace.Message): void => {
    const json: { meta?: { pid?: string; parentPid?: string } } = JSON.parse(
      new TextDecoder().decode(Trace.encodeTraceMessage(message)),
    );
    // The runtime mints its own pid; clients know the process by the pid EDGE minted.
    const local = handle?.pid;
    if (local !== undefined && descriptor !== undefined && json.meta !== undefined) {
      if (json.meta.pid === local) {
        json.meta.pid = descriptor.pid;
      }
      if (json.meta.parentPid === local) {
        json.meta.parentPid = descriptor.pid;
      }
    }
    record({ _tag: 'trace', seq: nextSeq++, message: json });
  };

  /** Records outputs and alarms as the supervisor needs them, and captures the RPC handlers the instance closes over. */
  const instrument = (process: Operation.Durable.Any): Operation.Durable.Any => {
    const encodeOutput = Schema.encodeUnknownSync(process.output);
    return {
      ...process,
      create: (ctx: Operation.DurableContext<any, any>) =>
        process
          .create(
            tracker.wrapContext({
              ...ctx,
              submitOutput: (output: unknown) => {
                record({ _tag: 'output', seq: nextSeq++, data: PluginProtocol.toCloneable(encodeOutput(output)) });
                ctx.submitOutput(output);
              },
            }),
          )
          .pipe(
            Effect.map((callbacks) => {
              rpcHandlers = callbacks.rpcHandlers;
              return tracker.wrapCallbacks(callbacks);
            }),
          ),
    };
  };

  /** The facet's own SQLite database, sanitized so the process cannot reach the runtime's `_cf_` tables. */
  const sqlServices = (): ServiceBroker.ServiceBroker => {
    const layer = SqlService.layerGuarded.pipe(Layer.provide(SqliteDoClient.SqliteClient.layer({ storage })));
    return ServiceBroker.succeed(SqlService.SqlService, () =>
      Layer.build(layer).pipe(
        Effect.map((context) => Context.get(context, SqlService.SqlService)),
        Effect.orDie,
      ),
    );
  };

  /**
   * The function context an invocation of the plugin's operations gets, opened over the process's space and held for
   * the facet's life, with the plugin's capabilities beside it.
   */
  const functionServices = async (
    activation: PluginActivation.Activation,
    process: Operation.Durable.Any,
    stored: PluginProtocol.ProcessDescriptor,
    spaceId: SpaceId | undefined,
  ): Promise<ServiceBroker.ServiceBroker> => {
    const { DATA_SERVICE, QUEUE_SERVICE, AI_SERVICE } = env;
    if (DATA_SERVICE === undefined || QUEUE_SERVICE === undefined || AI_SERVICE === undefined) {
      throw new Error(
        `The process ${process.key} declares services, which need DATA_SERVICE, QUEUE_SERVICE and AI_SERVICE.`,
      );
    }
    const scope = await EffectEx.runPromise(Scope.make());
    serviceScope = scope;
    const container = new ServiceContainer({}, DATA_SERVICE, QUEUE_SERVICE, AI_SERVICE);
    serviceContainer = container;
    const protocolContext = await createFunctionContext({
      serviceContainer: container,
      contextSpaceId: spaceId,
      serviceScope: scope,
      ...(env.CREDENTIALS_SERVICE === undefined || spaceId === undefined
        ? {}
        : { accessTokenService: HostServices.credentials(env.CREDENTIALS_SERVICE, spaceId) }),
    });
    const entities = InvocationRegistry.registryEntities(activation);
    const conversation = stored.environment?.conversation;
    const services =
      env.SERVICE_BROKER === undefined || spaceId === undefined
        ? undefined
        : await HostServices.bind(env.SERVICE_BROKER, {
            spaceId,
            ...(conversation === undefined ? {} : { conversation }),
          });
    const agent = HostServices.agentHost(services);
    const functionContext = new FunctionContext(protocolContext, {
      // The types each operation the process may invoke declares, which an invocation of it registers too.
      types: [
        ...activation.registeredTypes,
        ...(process.types ?? []),
        ...activation.operationHandlers.flatMap((handler) => handler.types ?? []),
      ],
      registry: entities,
      toolkits: [...activation.toolkits],
      registrySource: InvocationRegistry.edgeRegistry(env, entities),
      blobBackends: FileStorage.blobBackends(env),
      // The stack an invocation of the plugin's operations gets, held for the process's life.
      services: ServiceStack.make({
        activation,
        scope: {
          operations: env.COMPUTE,
          ...(services === undefined ? {} : { services }),
          ...(env.SERVICE_BROKER === undefined ? {} : { contracts: HostServices.contracts(env.SERVICE_BROKER) }),
          ...(stored.environment?.conversation === undefined ? {} : { conversation: stored.environment.conversation }),
          // A process that is no session prompts sessions over its space alone, as EDGE's built-in processes do.
          ...(agent === undefined ? {} : { agent }),
        },
        spaceId,
        pid: stored.pid,
        signal: lifetime.signal,
        refreshWorkingSet: async () => serviceContainer?.refreshWorkingSet(),
        // The process runtime invokes operations through its own handler set.
        operations: false,
      }),
    });
    // Its client and database are not on the scope, so closeServices closes it beside the scope.
    serviceContext = functionContext;
    await functionContext.open();
    const context = await EffectEx.runPromise(
      Layer.build(functionContext.createLayer()).pipe(Effect.provideService(Scope.Scope, scope)),
    );
    return ServiceBroker.fromContext(context);
  };

  const closeServices = async (): Promise<void> => {
    const scope = serviceScope;
    const context = serviceContext;
    serviceScope = undefined;
    serviceContext = undefined;
    serviceContainer = undefined;
    await context?.close();
    if (scope !== undefined) {
      await EffectEx.runPromise(Scope.close(scope, Exit.void));
    }
  };

  const initImpl = async (requested: PluginProtocol.ProcessDescriptor | undefined): Promise<void> => {
    const persisted = await storage.get<PluginProtocol.ProcessDescriptor>(StorageKey.DESCRIPTOR);
    const stored = requested ?? persisted;
    if (stored === undefined) {
      return;
    }
    const failure = await storage.get<StartFailure>(StorageKey.FAILURE);
    // A start that names a process this facet already holds revives it, unless its spawn failed: then it spawns again.
    const spawning = requested !== undefined && (persisted === undefined || failure !== undefined);
    // A failed process that was terminated stays TERMINATED, whatever starts it again.
    const settledFailure = failure !== undefined && (requested === undefined || failure.terminatedAt !== undefined);
    events = (await storage.get<PluginProtocol.HostedProcessEvent[]>(StorageKey.EVENTS)) ?? [];
    dropped = (await storage.get<number>(StorageKey.DROPPED)) ?? 0;
    nextSeq = dropped + events.length;
    if (settledFailure) {
      startFailure = failure;
      descriptor = stored;
      return;
    }
    if (failure !== undefined) {
      // Cleared before the retry, so an instance lost mid-spawn never answers FAILED for a process that started.
      startFailure = undefined;
      await storage.delete(StorageKey.FAILURE);
    }
    try {
      await startProcess(stored, requested);
    } catch (error) {
      log.warn('plugin process failed to start', { pid: stored.pid, key: stored.key, error });
      if (!spawning) {
        // Reviving a process that ran can fail for a passing reason (a slow activation), so a later call retries it.
        await closeServices();
        throw error;
      }
      // The process never ran, so nothing of it is kept but the reason; a later call answers FAILED rather than retrying.
      handle = undefined;
      definition = undefined;
      await closeServices();
      descriptor = stored;
      startFailure = { error: error instanceof Error ? error.message : String(error), at: Date.now() };
      await storage.put({ [StorageKey.DESCRIPTOR]: stored, [StorageKey.FAILURE]: startFailure });
    }
  };

  const startProcess = async (
    stored: PluginProtocol.ProcessDescriptor,
    requested: PluginProtocol.ProcessDescriptor | undefined,
  ): Promise<void> => {
    const activation = await getActivation();
    const process = activation.processes.find((entry) => entry.key === stored.key);
    if (process === undefined) {
      throw new Error(`The plugin contributes no process ${stored.key}.`);
    }
    registry = Registry.make();
    const spaceId = SpaceId.isValid(stored.spaceId) ? stored.spaceId : undefined;
    const services = needsFunctionServices(process)
      ? ServiceBroker.compose(sqlServices(), await functionServices(activation, process, stored, spaceId))
      : sqlServices();
    const manager = new ProcessManager.Impl({
      registry,
      // A facet's process carries no authority (a spawn sends none), so the verifier is never consulted.
      verifier: Verifier.make(),
      kvStore: keyValueStore(storage),
      traceSink: { write: recordTrace },
      runtimeName: Trace.CommonRuntimeName.edgeWorkerLoader,
      handlerSet: operationHandlers(activation, env, {
        spaceId,
        pid: stored.pid,
        refreshWorkingSet: async () => serviceContainer?.refreshWorkingSet(),
      }),
      serviceBroker: services,
    });
    descriptor = stored;
    if (requested !== undefined) {
      await storage.put(StorageKey.DESCRIPTOR, requested);
    }
    definition = instrument(process);
    // A process persisted by an earlier instance is revived rather than spawned again.
    await EffectEx.runPromise(manager.startup());
    const existing = await EffectEx.runPromise(manager.list({ key: definition.key }));
    if (existing.length > 0) {
      handle = await EffectEx.runPromise(existing[0].hydrate(definition));
      tracker.restore(handle.alarmDueAt);
    } else {
      handle = await EffectEx.runPromise(manager.spawn(definition, toSpawnOptions(stored)));
      await EffectEx.runPromise(tracker.settle(registry, handle));
    }
    log('plugin process initialized', { pid: stored.pid, key: stored.key });
  };

  /**
   * Memoized for the instance; reset on failure so a later call or alarm can retry. An instance that found nothing to
   * host initializes again when a spawn names the process.
   */
  const init = async (requested?: PluginProtocol.ProcessDescriptor): Promise<void> => {
    const memoize = () =>
      (initPromise ??= initImpl(requested).catch((error) => {
        initPromise = undefined;
        throw error;
      }));
    const settled = initPromise !== undefined;
    const awaited = memoize();
    await awaited;
    // A start after a failed spawn that an earlier call settled tries the spawn again.
    const failedEarlier =
      settled && handle === undefined && startFailure !== undefined && startFailure.terminatedAt === undefined;
    if (requested !== undefined && (descriptor === undefined || failedEarlier)) {
      // Only the first of concurrent starts resets it; the others await that one retry.
      if (initPromise === awaited) {
        initPromise = undefined;
      }
      await memoize();
    }
  };

  const toInfo = (): PluginProtocol.HostedProcessInfo | undefined => {
    if (handle === undefined && descriptor !== undefined && startFailure !== undefined) {
      return failedInfo(descriptor, startFailure);
    }
    if (handle === undefined || descriptor === undefined) {
      return undefined;
    }
    const status = handle.status;
    return {
      pid: descriptor.pid,
      parentPid: descriptor.parentPid ?? null,
      key: handle.key,
      params: { name: handle.params.name, annotations: annotationValues(handle.params.annotations) },
      environment: handle.environment,
      state: status.state,
      alarmDueAt: tracker.dueAt ?? handle.alarmDueAt ?? null,
      error: failureOf(status),
      startedAt: status.startedAt.getTime(),
      ...(Option.isSome(status.completedAt) ? { completedAt: status.completedAt.value.getTime() } : {}),
      metrics: { wallTime: 0, inputCount: 0, outputCount: 0 },
    };
  };

  /** Settles what the call caused, persists the ring and answers the process's state. */
  const answer = async (
    options?: Parameters<ProcessSettle.Tracker['settle']>[2],
  ): Promise<PluginProtocol.HostedProcessInfo | undefined> => {
    if (handle !== undefined && registry !== undefined) {
      await EffectEx.runPromise(tracker.settle(registry, handle, options));
    }
    await flush();
    return toInfo();
  };

  return {
    start: async (requested) => {
      await init(requested);
      const info = await answer();
      if (info === undefined) {
        throw new Error(`The process ${requested.pid} did not start.`);
      }
      return info;
    },

    status: async () => {
      await init();
      return toInfo();
    },

    submitInput: async (input) => {
      await init();
      if (handle === undefined || definition === undefined) {
        return toInfo();
      }
      const decoded = Schema.decodeUnknownSync(Schema.toType(definition.input))(input);
      await EffectEx.runPromise(handle.submitInput(decoded));
      return answer();
    },

    readEvents: async (cursor) => {
      await init();
      return {
        events: events.filter((event) => event.seq >= cursor),
        cursor: nextSeq,
        truncated: cursor < dropped,
        info: toInfo(),
      };
    },

    drain: async ({ untilIdle = false, maxRounds = DEFAULT_DRAIN_ROUNDS, waitForFutureAlarms = false } = {}) => {
      await init();
      const current = handle;
      if (current === undefined) {
        const info = toInfo();
        return info && { rounds: 0, exhausted: true, info };
      }
      if (!untilIdle) {
        if (waitForFutureAlarms) {
          await EffectEx.runPromise(
            current.runUntilSettled({ waitForFutureAlarms }).pipe(Effect.catchDefect(() => Effect.void)),
          );
        }
        const info = await answer();
        return info && { rounds: 1, exhausted: true, info };
      }
      let rounds = 0;
      for (; rounds < maxRounds; rounds++) {
        const state = current.status.state;
        if (state === Process.State.SUCCEEDED || state === Process.State.FAILED || state === Process.State.TERMINATED) {
          break;
        }
        const before = nextSeq;
        await EffectEx.runPromise(
          current.runUntilSettled({ waitForFutureAlarms }).pipe(Effect.catchDefect(() => Effect.void)),
        );
        await flush();
        if (nextSeq === before) {
          break;
        }
      }
      const info = toInfo();
      return info && { rounds, exhausted: rounds < maxRounds, info };
    },

    terminate: async () => {
      await init();
      if (handle === undefined) {
        if (startFailure !== undefined && startFailure.terminatedAt === undefined) {
          startFailure = { ...startFailure, terminatedAt: Date.now() };
          await storage.put(StorageKey.FAILURE, startFailure);
        }
        return toInfo();
      }
      await EffectEx.runPromise(handle.terminate());
      await flush();
      lifetime.abort();
      await closeServices();
      return toInfo();
    },

    rpcFetch: async (request) => {
      await init();
      const process = definition;
      const handlers = rpcHandlers;
      if (process?.rpcs === undefined || handlers === undefined) {
        return new Response('No process with an RPC group is hosted by this facet', { status: 404 });
      }
      const rpcs = process.rpcs;
      const response = await EffectEx.runPromise(
        Effect.gen(function* () {
          const app = yield* RpcServer.toHttpEffect(rpcs);
          const served = yield* app;
          const web = HttpServerResponse.toWeb(served);
          // Buffered inside the scope: closing it would cut a streamed body short.
          const body = yield* Effect.promise(() => web.arrayBuffer());
          return new Response(body, { status: web.status, headers: web.headers });
        }).pipe(
          Effect.provide(handlers),
          Effect.provide(RpcSerialization.layerNdjson),
          Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
          Effect.scoped,
        ),
      );
      await flush();
      return response;
    },

    runAlarm: async () => {
      // A fresh instance revives the process, which re-arms its alarm from the persisted due-time; it fires next tick.
      await init();
      return answer({ deadline: ProcessSettle.ALARM_SETTLE_DEADLINE });
    },
  };
};

/** The answer for a process that never started: FAILED since it was asked for, with the reason, until it is terminated. */
const failedInfo = (
  descriptor: PluginProtocol.ProcessDescriptor,
  failure: StartFailure,
): PluginProtocol.HostedProcessInfo => ({
  pid: descriptor.pid,
  parentPid: descriptor.parentPid ?? null,
  key: descriptor.key,
  params: { name: descriptor.name ?? null, annotations: descriptor.annotations ?? {} },
  // The space that routed the spawn, as a started process records it, so the space's routes still find it.
  environment: {
    ...descriptor.environment,
    ...(SpaceId.isValid(descriptor.spaceId) ? { space: descriptor.spaceId } : {}),
  },
  state: failure.terminatedAt === undefined ? Process.State.FAILED : Process.State.TERMINATED,
  alarmDueAt: null,
  error: failure.error,
  startedAt: failure.at,
  completedAt: failure.terminatedAt ?? failure.at,
  metrics: { wallTime: 0, inputCount: 0, outputCount: 0 },
});

const failureOf = (status: Process.Status): string | null => {
  const exit = Option.getOrUndefined(status.exit);
  if (status.state !== Process.State.FAILED || exit === undefined || Exit.isSuccess(exit)) {
    return null;
  }
  const error = Cause.squash(exit.cause);
  return error instanceof Error ? error.message : String(error);
};

const EnvironmentSchema = Schema.Struct({
  space: Schema.optional(SpaceId),
  conversation: Schema.optional(URI.Schema),
});

/** The process's annotation values, which are already encoded, as they cross the facet. */
const annotationValues = (annotations: Annotation.Dictionary): PluginProtocol.CloneableRecord =>
  Object.fromEntries(Object.entries(annotations).map(([key, value]) => [key, PluginProtocol.toCloneable(value)]));

/** Space ids, URIs and annotation keys are branded and arrive as JSON, so each is decoded rather than asserted. */
const toSpawnOptions = (descriptor: PluginProtocol.ProcessDescriptor): Process.SpawnOptions => ({
  ...(descriptor.name !== undefined ? { name: descriptor.name } : {}),
  // Always the space that routed the spawn, whatever the caller named.
  environment: Schema.decodeUnknownSync(EnvironmentSchema)({
    ...(descriptor.environment ?? {}),
    space: descriptor.spaceId,
  }),
  ...(descriptor.annotations !== undefined
    ? { annotations: Schema.decodeUnknownSync(Annotation.Dictionary)(descriptor.annotations) }
    : {}),
});

/** `KeyValueStore` over the facet's storage, where the process runtime persists its records and `StorageService`. */
const keyValueStore = (storage: DurableObjectStorage): KeyValueStore.KeyValueStore =>
  KeyValueStore.makeStringOnly({
    get: (key) => attempt('get', key, () => storage.get<string>(key)),
    set: (key, value) => attempt('set', key, () => storage.put(key, value)),
    remove: (key) => attempt('remove', key, () => storage.delete(key)).pipe(Effect.asVoid),
    clear: attempt('clear', undefined, () => storage.deleteAll()),
    size: attempt('size', undefined, () => storage.list()).pipe(Effect.map((entries) => entries.size)),
    keys: attempt('keys', undefined, () => storage.list()).pipe(Effect.map((entries) => [...entries.keys()])),
  });

const attempt = <T>(
  method: string,
  key: string | undefined,
  run: () => Promise<T>,
): Effect.Effect<T, KeyValueStore.KeyValueStoreError> =>
  Effect.tryPromise({
    try: run,
    catch: (cause) =>
      new KeyValueStore.KeyValueStoreError({
        message: `Durable Object storage ${method} failed`,
        method,
        ...(key !== undefined ? { key } : {}),
        cause,
      }),
  });

/** Services the facet's runtime provides on its own: its SQL database, and the plugin's operations through the handler set. */
const RUNTIME_SERVICE_KEYS: ReadonlySet<string> = new Set([SqlService.SqlService.key, Operation.Service.key]);

/** Whether the process declares a service only its space's function context has (its database, AI, credentials). */
const needsFunctionServices = (process: Operation.Durable.Any): boolean =>
  [...process.services, ...(process.optionalServices ?? [])].some((tag) => !RUNTIME_SERVICE_KEYS.has(tag.key));

/**
 * The operations the process invokes: the plugin's own in this isolate, and any other plugin's through EDGE's router,
 * as a nested call of the process (`pid`) in its space.
 */
const operationHandlers = (
  activation: PluginActivation.Activation,
  env: PluginProtocol.Env,
  options: HostServices.OperationHostOptions,
): OperationHandlerSet.OperationHandlerSet => {
  const local = OperationHandlerSet.make(...activation.operationHandlers);
  return env.COMPUTE === undefined ? local : HostServices.withOperationHost(local, env.COMPUTE, options);
};
