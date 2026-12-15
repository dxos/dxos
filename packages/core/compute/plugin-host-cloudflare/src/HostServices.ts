//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';

import type * as Capabilities from '@dxos/app-framework/Capabilities';
import { handOffWorkingSet } from '@dxos/compute-runtime';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Database, Entity, Obj } from '@dxos/echo';
import * as HostProcessManager from '@dxos/edge-compute/host-process-manager';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError } from '@dxos/errors';
import { DXN, EntityId, type SpaceId, URI } from '@dxos/keys';
import { log } from '@dxos/log';
import { ErrorCodec } from '@dxos/protocols';
import type { EdgeFunctionEnv, PluginProtocol } from '@dxos/protocols';

import * as Output from './Output.ts';
import * as RequestContext from './RequestContext.ts';

//
// What operation-service gives a handler beyond its function context (EDGE-PLUGINS F-5.7): services only EDGE holds,
// and other plugins' operations.
//

type Handler = Operation.WithHandler<Operation.Definition.Any>;

/** A call to a service EDGE serves failed; `context` names the service, the method and the error EDGE reported. */
export class HostServiceError extends BaseError.extend('HostServiceError', 'The EDGE service call failed.') {}

/** A method of a service proxied to EDGE: an Effect, or a Stream for the methods its descriptor names. */
type Method = (
  ...args: readonly unknown[]
) => Effect.Effect<unknown, HostServiceError> | Stream.Stream<unknown, HostServiceError>;

type Proxied = Readonly<Record<string, Method>>;

/** Properties a proxy must not answer: a thenable check, or a probe by the runtime, is not a method call. */
const NOT_METHODS = new Set(['then', 'toJSON', 'constructor']);

const call = (
  host: PluginProtocol.ServiceHost,
  service: string,
  method: string,
  args: readonly unknown[],
): Effect.Effect<unknown, HostServiceError> =>
  Effect.tryPromise({
    try: () =>
      host.call(
        service,
        method,
        args.map((arg) => Output.encode(arg)),
      ),
    catch: (cause) => new HostServiceError({ cause, context: { service, method } }),
  }).pipe(
    Effect.flatMap((result) =>
      result.ok
        ? Effect.succeed(result.value)
        : Effect.fail(
            new HostServiceError({
              message: result.error.message,
              context: { service, method, name: result.error.name },
            }),
          ),
    ),
  );

/** A service whose every method calls EDGE with JSON arguments; a method that returns a stream gets its items as an array. */
const makeProxy = (descriptor: PluginProtocol.ServiceDescriptor, host: PluginProtocol.ServiceHost): Proxied => {
  const streams = new Set(descriptor.streams ?? []);
  return new Proxy<Proxied>(
    {},
    {
      get: (_target, property) => {
        if (typeof property !== 'string' || NOT_METHODS.has(property)) {
          return undefined;
        }
        return streams.has(property)
          ? (...args: readonly unknown[]) =>
              Stream.fromIterableEffect(
                call(host, descriptor.key, property, args).pipe(
                  Effect.flatMap((value) =>
                    Array.isArray(value)
                      ? Effect.succeed(value)
                      : Effect.fail(
                          new HostServiceError({
                            message: 'EDGE answered a stream with something other than a list.',
                            context: { service: descriptor.key, method: property },
                          }),
                        ),
                  ),
                ),
              )
          : (...args: readonly unknown[]) => call(host, descriptor.key, property, args);
      },
    },
  );
};

/** A service whose every method calls EDGE once, for a plugin's {@link Capabilities.HostServiceAdapter} to wrap. */
const makeCallProxy = (key: string, host: PluginProtocol.ServiceHost): Capabilities.HostServiceProxy =>
  new Proxy<Capabilities.HostServiceProxy>(
    {},
    {
      get: (_target, property) =>
        typeof property !== 'string' || NOT_METHODS.has(property)
          ? undefined
          : (...args: readonly unknown[]) => call(host, key, property, args),
    },
  );

/** EDGE's process manager among `services`, as each of its methods one call to EDGE; absent where EDGE serves none. */
export const processManagerHost = (
  services: PluginProtocol.HostServices | undefined,
): Capabilities.HostServiceProxy | undefined =>
  services?.descriptors.some(({ key }) => key === HostProcessManager.PROCESS_MANAGER_HOST_KEY)
    ? makeCallProxy(HostProcessManager.PROCESS_MANAGER_HOST_KEY, services.host)
    : undefined;

/**
 * The key EDGE serves `Agent.Service` under to a process a bundle hosts: each session verb one call whose value is the
 * verb's `AgentResult`, over the process's space alone, as a built-in process that is no session gets it.
 */
export const AGENT_HOST_KEY = '@dxos/compute/Agent.Service';

/** EDGE's `Agent.Service` among `services`, each verb one call to EDGE; absent where EDGE serves none. */
export const agentHost = (services: PluginProtocol.HostServices | undefined): PluginProtocol.AgentService | undefined =>
  services?.descriptors.some(({ key }) => key === AGENT_HOST_KEY)
    ? new Proxy<PluginProtocol.AgentService>(
        // The verbs are the properties the proxy answers; the target holds none of them.
        Object.create(null),
        {
          get: (_target, verb) =>
            typeof verb !== 'string' || NOT_METHODS.has(verb)
              ? undefined
              : async (...args: readonly unknown[]) => {
                  const result = await services.host.call(AGENT_HOST_KEY, verb, args);
                  return result.ok ? result.value : { ok: false, error: result.error };
                },
        },
      )
    : undefined;

/**
 * Adapters every bundle gets, after its own (so a plugin's adapter under the same service wins): EDGE's process control
 * as `Process.ManagerService`, so an operation drives processes through `@dxos/compute` alone.
 */
export const builtinAdapters: readonly Capabilities.HostServiceAdapter[] = [
  {
    host: HostProcessManager.PROCESS_MANAGER_HOST_KEY,
    service: Process.ManagerService.key,
    make: (host) => HostProcessManager.make(host, Registry.make()),
  },
];

/**
 * A provider for every service EDGE serves to this invocation, keyed as the plugin declares it: Effect resolves a
 * service by its key, so a proxy under the same key satisfies the plugin's own tag. The first adapter of a service wins,
 * and any adapter wins over the generic proxy of the same key.
 */
export const providers = (
  services: PluginProtocol.HostServices | undefined,
  adapters: readonly Capabilities.HostServiceAdapter[] = [],
): Service.AnyProvider[] => {
  if (services === undefined || services.descriptors.length === 0) {
    return [];
  }
  const proxies = new Map(
    services.descriptors.map((descriptor) => [descriptor.key, makeProxy(descriptor, services.host)]),
  );
  const served = new Map<string, unknown>();
  for (const adapter of adapters) {
    if (proxies.has(adapter.host) && !served.has(adapter.service)) {
      served.set(adapter.service, adapter.make(makeCallProxy(adapter.host, services.host)));
    }
  }
  for (const [key, proxy] of proxies) {
    if (!served.has(key)) {
      served.set(key, proxy);
    }
  }
  return [...served].map(([key, service]) => {
    const tag = Context.Service<unknown>(key);
    return Service.provide(tag, { lifecycle: 'application', make: () => Layer.succeed(tag, service) });
  });
};

/**
 * The broker's services for one space and conversation, as an invocation's {@link PluginProtocol.HostServices}: what a
 * process's facet, which holds no invocation, serves its operations.
 */
export const bind = async (
  broker: PluginProtocol.ServiceBrokerHost,
  options: PluginProtocol.ServiceBrokerOptions,
): Promise<PluginProtocol.HostServices> => ({
  descriptors: await broker.services(),
  host: { call: (service, method, args) => broker.call(service, method, args, options) },
});

/** `CREDENTIALS_SERVICE`, which serves every space, as the service of one: each request names it (EDGE spec D-27). */
export const credentials = (
  service: EdgeFunctionEnv.AccessTokenService,
  spaceId: string,
): EdgeFunctionEnv.AccessTokenService => ({
  getAccessToken: (ctx, request) => service.getAccessToken(ctx, { ...request, spaceId }),
});

/**
 * The broker as EDGE's contract router: a member's call is one broker call of the contract's key with the payload's
 * JSON text as its argument, and the result's JSON text as its value (EDGE spec D-14).
 */
export const contracts = (broker: PluginProtocol.ServiceBrokerHost): PluginProtocol.ContractHost => ({
  call: async (service, member, payload, options) => {
    const result = await broker.call(service, member, [payload], options);
    if (!result.ok) {
      return result;
    }
    return typeof result.value === 'string'
      ? { ok: true, value: result.value }
      : { ok: false, error: { code: 'failed', message: `${service} answered ${member} with no JSON text.` } };
  },
});

/** The bare key EDGE routes by (`org.example.op`). */
const bareKey = (key: string): string => (DXN.isDXN(key) ? DXN.getName(key) : key);

export type OperationsOptions = {
  /** The invocation's stack, from which each of the bundle's own operations gets a fresh context of what it declares. */
  readonly broker: ServiceBroker.ServiceBroker;
  /** The invocation's database, undefined outside a space. */
  readonly database: Database.Database | undefined;
  /** The bundle's own handlers, run in process. */
  readonly handlers: readonly Handler[];
  /** EDGE's router, for every other operation; without it only the bundle's own run. */
  readonly host: PluginProtocol.OperationHost | undefined;
  readonly spaceId: SpaceId | undefined;
  readonly conversation: string | undefined;
  /** The invocation's pid, every nested invocation's parent. */
  readonly pid: string;
  readonly idSeed: PluginProtocol.IdSeed | undefined;
  /** What each call through `host` carries from the invocation; a process's facet has none. */
  readonly context?: PluginProtocol.InvocationContext;
  /**
   * Brings the invocation's documents up to date with EDGE (`ServiceContainer.refreshWorkingSet`). Called when a
   * nested call to another invocation returns, since this invocation's data plane is pull-only and would otherwise
   * continue on the space as it stood before the callee wrote to it.
   */
  readonly refreshWorkingSet?: () => Promise<void>;
};

/**
 * `Operation.Service` for a bundle's handler: an operation of the bundle runs in process, keeping its inputs' live
 * objects; any other re-enters EDGE's router, which runs it in the bundle that implements it.
 */
export const makeOperations = ({
  broker,
  database,
  handlers,
  host,
  spaceId,
  conversation,
  pid,
  idSeed,
  context,
  refreshWorkingSet,
}: OperationsOptions): Operation.OperationService => {
  const local = (op: Operation.Definition.Any): Handler | undefined => {
    const key = bareKey(String(op.meta.key));
    return handlers.find((entry) => bareKey(String(entry.meta.key)) === key);
  };

  const remote = (op: Operation.Definition.Any, input: unknown, options: Operation.InvokeOptions | undefined) => {
    if (host === undefined) {
      return Effect.die(
        new Error(`${String(op.meta.key)} is not an operation of this plugin, and EDGE serves no others.`),
      );
    }
    const target = options?.spaceId ?? spaceId;
    const nested: PluginProtocol.OperationOptions = {
      ...RequestContext.contextFor(context, spaceId, target),
      ...(target === undefined ? {} : { spaceId: target }),
      ...((options?.conversation ?? conversation) === undefined
        ? {}
        : { conversation: options?.conversation ?? conversation }),
      parentPid: pid,
      // TEST-ONLY: a child seed drawn from the seeded stream keeps the whole call tree reproducible.
      ...(idSeed === undefined ? {} : { idSeed: { time: idSeed.time, seed: childSeed(EntityId.random()) } }),
    };
    return Effect.promise(async () => {
      const encoded = await byReference(input);
      // Whether it succeeded or not, the callee may have written: its output's refs, and anything this invocation
      // reads next, resolve against the space as it left it.
      return handOffWorkingSet(databaseOf(), refreshWorkingSet, () =>
        host.invoke(bareKey(String(op.meta.key)), encoded, nested),
      );
    }).pipe(
      Effect.flatMap((result) =>
        result.ok
          ? Effect.promise(() => loadEntities(result.output))
          : // The callee's own error, as operation-service would have raised it.
            Effect.die(
              result.error.encoded === undefined
                ? new Error(`${String(op.meta.key)} failed on EDGE: ${result.error.message}`)
                : ErrorCodec.decode(result.error.encoded),
            ),
      ),
    );
  };

  /** Where another bundle's call finds the objects this one passes it. */
  const databaseOf = (): Database.Database | undefined => database;

  /**
   * The input with every entity as a reference: one this invocation has not added yet is added and flushed first, so
   * the callee loads the graph it heads, as an in-process call would receive it.
   */
  const byReference = async (input: unknown): Promise<unknown> => {
    const database = databaseOf();
    if (database === undefined) {
      return Output.encode(input);
    }
    const unsaved = collectEntities(input).filter((entity) => Obj.getDatabase(entity) === undefined);
    if (unsaved.length > 0) {
      for (const entity of unsaved) {
        database.add(entity);
      }
      // Stored, not indexed: the callee loads a reference by id.
      await database.flush({ indexes: false });
    }
    return Output.encode(input, { entities: 'reference' });
  };

  /** The output with each entity's JSON form and each ref restored from this invocation's database. */
  const loadEntities = async (output: unknown): Promise<unknown> => {
    const database = databaseOf();
    return database === undefined
      ? output
      : Output.decodeEntities(
          output,
          (uri) => database.makeRef(URI.make(uri)).load(),
          (uri) => database.makeRef(URI.make(uri)),
        );
  };

  /**
   * TEST-ONLY. Re-pins the seed as operation-service does for a nested invocation, which then mints its pid: the
   * caller's ids after the call continue the child's stream, so a replayed fixture sees the same ids on both paths.
   */
  const pinChildSeed = (): void => {
    if (idSeed !== undefined) {
      EntityId.dangerouslySetSeed(idSeed.time, childSeed(EntityId.random()));
      EntityId.random();
    }
  };

  /** The output of a local run is the handler's value; of a remote one its encoded form, decoded here. */
  const run = <I, O>(
    op: Operation.Definition<I, O>,
    input: unknown,
    options: Operation.InvokeOptions | undefined,
  ): Effect.Effect<O> => {
    const handler = local(op);
    return (
      handler === undefined
        ? // With a database the entities and refs are restored, so the output is checked against the type side.
          remote(op, input, options).pipe(
            Effect.flatMap((output) =>
              databaseOf() === undefined ? Schema.decodeUnknownEffect(op.output)(output) : checkOutput(op, output),
            ),
          )
        : // A fresh context of what the operation declares, as any host runs it; its services are released when it returns.
          Effect.suspend(() => {
            pinChildSeed();
            return RequestContext.runFresh(handler, input, broker);
          }).pipe(Effect.flatMap((output) => checkOutput(op, output)))
    ).pipe(Effect.orDie);
  };

  const service: Operation.OperationService = {
    invoke: (op, ...[input, options]) => run(op, input, options),
    // Run to completion before the invocation returns, since workerd drops work left running after it; a followup's
    // failure does not fail the operation that emitted it, as in compute-runtime.
    schedule: (op, ...[input, options]) =>
      run(op, input, options).pipe(
        Effect.exit,
        Effect.tap((exit) =>
          Exit.isFailure(exit)
            ? Effect.sync(() => log.warn('scheduled operation failed', { key: op.meta.key }))
            : Effect.void,
        ),
        Effect.asVoid,
      ),
    invokePromise: (op, ...[input, options]) =>
      EffectEx.runPromise(run(op, input, options)).then(
        (data) => ({ data }),
        (error: unknown) => ({ error: error instanceof Error ? error : new Error(String(error)) }),
      ),
  };
  return service;
};

/**
 * `Operation.Service` from {@link makeOperations}, in place of the shared one, which needs a deployed id. Requires the
 * stack's broker, which the bundle's own operations get their contexts from.
 */
export const operations = (options: Omit<OperationsOptions, 'broker' | 'database'>): Service.AnyProvider =>
  Service.provide(Operation.Service, {
    lifecycle: 'application',
    requires: [ServiceBroker.ServiceBroker, Database.Service],
    make: () =>
      Layer.effect(
        Operation.Service,
        Effect.gen(function* () {
          const broker = yield* ServiceBroker.ServiceBroker;
          const service = yield* Database.Service;
          return makeOperations({ ...options, broker, database: databaseOrUndefined(() => service.db) });
        }),
      ),
  });

/** Outside a space `Database.notAvailable` throws on access. */
const databaseOrUndefined = (read: () => Database.Database): Database.Database | undefined => {
  try {
    return read();
  } catch {
    return undefined;
  }
};

/**
 * The output checked against the operation's type side and returned as it is: decoding would rebuild a struct around
 * every field, so a live object would come back as a plain copy that `Obj.instanceOf` rejects.
 */
const checkOutput = <I, O>(op: Operation.Definition<I, O>, output: unknown) => {
  const type = Schema.toType(op.output);
  return Schema.is(type)(output) ? Effect.succeed(output) : Schema.decodeUnknownEffect(type)(output);
};

/** TEST-ONLY. FNV-1a of an id, as operation-service derives a nested invocation's seed. */
const childSeed = (id: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index++) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

/** Every entity in plain objects and arrays, outermost first. */
const collectEntities = (value: unknown, seen = new WeakSet<object>()): Entity.Unknown[] => {
  if (Entity.isEntity(value)) {
    return [value];
  }
  if (value === null || typeof value !== 'object' || seen.has(value)) {
    return [];
  }
  seen.add(value);
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    return [];
  }
  return Object.values(value).flatMap((entry) => collectEntities(entry, seen));
};

/**
 * A process's handler set: `local` first, then every other key through EDGE's router (`env.COMPUTE`), as an
 * invocation's {@link makeOperations} reaches it. Resolved optimistically, since asking EDGE whether a plugin serves
 * the key would cost an RPC per lookup; a key none serves fails the invocation there.
 */
export type OperationHostOptions = Pick<OperationsOptions, 'spaceId' | 'pid' | 'refreshWorkingSet'>;

export const withOperationHost = (
  local: OperationHandlerSet.OperationHandlerSet,
  host: PluginProtocol.OperationHost,
  options: OperationHostOptions,
): OperationHandlerSet.OperationHandlerSet => ({
  [OperationHandlerSet.TypeId]: OperationHandlerSet.TypeId,
  definitions: () => local.definitions(),
  getHandlers: () => local.getHandlers(),
  handlers: local.handlers,
  getHandlerFor: async (key) => (await local.getHandlerFor(key)) ?? remoteHandler(bareKey(key), host, options),
});

/** Runs `key` on EDGE with the calling process's database, which holds the entities its input refers to. */
const remoteHandler = (
  key: string,
  host: PluginProtocol.OperationHost,
  { spaceId, pid, refreshWorkingSet }: OperationHostOptions,
): Handler => {
  // Named by the caller's key, which only EDGE resolves; permissive schemas, since the caller holds the real definition
  // and validates against it.
  const meta = { key: DXN.make(key) };
  const definition = Operation.make({ input: Schema.Unknown, output: Schema.Unknown, meta });
  return Operation.withHandler(definition, (input) =>
    Effect.flatMap(
      Effect.all([Effect.serviceOption(Database.Service), Effect.serviceOption(Process.EnvironmentService)]),
      ([database, environment]) =>
        makeOperations({
          // No local handlers, so nothing is built from the broker.
          broker: ServiceBroker.empty,
          database: Option.isSome(database) ? databaseOrUndefined(() => database.value.db) : undefined,
          handlers: [],
          host,
          spaceId,
          // The calling process's conversation, so the operation runs in the session the process works for.
          conversation: Option.getOrUndefined(environment)?.conversation,
          pid,
          idSeed: undefined,
          ...(refreshWorkingSet === undefined ? {} : { refreshWorkingSet }),
        }).invoke(definition, input),
    ),
  );
};
