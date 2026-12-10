//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as PluginManifest from '@dxos/app-framework/PluginManifest';
import { EdgeServices } from '@dxos/compute-runtime';
import { wrapFunctionHandler } from '@dxos/compute-runtime/protocol';
import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import * as Service from '@dxos/compute/Service';
import * as Skill from '@dxos/compute/Skill';
import * as Trace from '@dxos/compute/Trace';
import { type Entity, Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError, messageOf } from '@dxos/errors';
import { ServiceContainer, createFunctionContext } from '@dxos/functions-runtime-cloudflare';
import { DXN, EntityId, SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { ErrorCodec, type FunctionProtocol, PluginProtocol } from '@dxos/protocols';

import * as FileStorage from './FileStorage.ts';
import * as HostServices from './HostServices.ts';
import * as Output from './Output.ts';
import * as PluginActivation from './PluginActivation.ts';
import * as PluginCatalog from './PluginCatalog.ts';
import * as PluginService from './PluginService.ts';
import * as RegistrySource from './RegistrySource.ts';
import * as RequestContext from './RequestContext.ts';
import * as HostProviders from './services/index.ts';
import * as TypeSource from './TypeSource.ts';

/**
 * The protocol version this host speaks. The loader's generated main module reads it from the vendored host, which a
 * bundle keeps from its publish, so EDGE learns each bundle's version without activating it.
 */
export const PROTOCOL_VERSION: number = PluginProtocol.PROTOCOL_VERSION;

export class OperationNotFoundError extends BaseError.extend('OperationNotFoundError', 'Operation not found') {}

export class ServiceNotFoundError extends BaseError.extend('ServiceNotFoundError', 'Service not found') {}

export class InvalidRequestError extends BaseError.extend('InvalidRequestError', 'Invalid plugin host request') {}

/** The host of one release's plugins. */
export interface Host {
  /** The bundle's catalog. */
  describe(): Promise<PluginProtocol.Catalog>;
  /** Runs an operation; a failure is returned as data, since Workers RPC drops an error's class and stack. */
  invoke(
    request: PluginProtocol.InvokeRequest,
    env: PluginProtocol.Env,
    scope?: PluginProtocol.InvocationScope,
  ): Promise<PluginProtocol.InvokeResult>;
  /** Runs one member of a contract the primary plugin provides; a failure is returned as data, as for `invoke`. */
  callService(
    request: PluginProtocol.ServiceCallRequest,
    env: PluginProtocol.Env,
    scope?: PluginProtocol.InvocationScope,
  ): Promise<PluginProtocol.ServiceCallResult>;
}

export type Options = {
  /** Bound on plugin activation; past it the activation is abandoned so the next request can retry. */
  readonly activationTimeout?: number;
};

const DEFAULT_ACTIVATION_TIMEOUT = 20_000;

/** EDGE invokes operations by their bare key (`org.example.op`); an operation's own key is a DXN (`dxn:org.example.op`). */
const operationKeyName = (key: string): string => (DXN.isDXN(key) ? DXN.getName(key) : key);

/**
 * A plugin from its bundle's `manifest.json`, the way every host builds one: each module body loads through `loaders`,
 * keyed by the URL the manifest gives it, when the module activates.
 */
export const fromManifest = (manifest: unknown, loaders: Plugin.ManifestLoaders): Plugin.Plugin => {
  // A plugin runs alone on EDGE: what it imports from another plugin's package is vendored, and no other plugin is
  // activated beside it, so its `dependsOn` is not resolved.
  const { dependsOn: _dependsOn, ...standalone } = Schema.decodeUnknownSync(PluginManifest.Manifest)(manifest);
  const definition = PluginManifest.toDefinition(standalone);
  if (definition === undefined) {
    throw new InvalidRequestError({ message: 'The plugin manifest lists no modules.' });
  }
  return Plugin.fromManifest(definition, loaders).make();
};

/**
 * Hosts plugins as the main module of an EDGE plugin release.
 *
 * `makePlugins` is called inside the first request, so plugin options may read request-scoped state.
 */
export const make = (makePlugins: () => PluginActivation.Plugins, options: Options = {}): Host => {
  const getActivation = memoizeActivation(makePlugins, options.activationTimeout ?? DEFAULT_ACTIVATION_TIMEOUT);

  const describe = async () => PluginCatalog.make(await getActivation());

  /** Runs `handler` in one invocation's context; `operationKey` names the invocation in its trace. */
  const run = async (
    activation: PluginActivation.Activation,
    handler: Operation.WithHandler<Operation.Definition.Any>,
    operationKey: string,
    request: { readonly input?: unknown; readonly spaceId?: string },
    env: PluginProtocol.Env,
    scope: PluginProtocol.InvocationScope,
  ): Promise<unknown> => {
    const spaceId = request.spaceId;
    if (spaceId !== undefined && !SpaceId.isValid(spaceId)) {
      throw new InvalidRequestError({ message: `Invalid spaceId: ${spaceId}` });
    }
    if ((scope.conversation !== undefined || scope.agent !== undefined) && spaceId === undefined) {
      throw new InvalidRequestError({
        message: 'An agent session or a conversation is served in a space, and the request names none.',
      });
    }

    // Built before the seed and the cancel listener: these ids are not the handler's, and a throw here holds nothing.
    const registry = spaceId === undefined ? undefined : registryEntities(activation);

    // TEST-ONLY: the seed is a static of the shared `EntityId`, so concurrent invocations on one isolate race; only
    // trusted test harnesses set it.
    if (scope.idSeed !== undefined) {
      EntityId.dangerouslySetSeed(scope.idSeed.time, scope.idSeed.seed);
    }

    // A caller that minted the pid owns the start and end envelopes: only it outlives an isolate killed mid-run.
    const callerOwnsEnvelopes = scope.pid !== undefined;
    const pid = scope.pid ?? EntityId.random();
    const info = { key: operationKey, name: handler.meta.name ?? operationKey };
    const trace = new RequestContext.TraceForwarder(scope.traceSink, {
      pid,
      parentPid: scope.parentPid,
      runId: scope.runId,
      processName: operationKey,
      space: spaceId,
      runtimeName: Trace.CommonRuntimeName.edgeWorkerLoader,
    });
    const cancellation = RequestContext.listenForCancel(scope.cancellation);

    if (!callerOwnsEnvelopes) {
      trace.start(info);
    }
    // The in-process rpc clients bridged onto the bindings live for one invocation.
    const serviceScope = Effect.runSync(Scope.make());
    try {
      // Set once the invocation's context exists; a nested call can only return after that.
      let serviceContainer: ServiceContainer | undefined;
      const contracts: PluginService.Options = {
        local: activation.serviceHandlers,
        host: scope.contracts,
        spaceId,
        conversation: scope.conversation,
        pid,
        idSeed: scope.idSeed,
      };
      const hostServices = HostServices.providers(scope.services, [
        ...activation.capabilities.getAll(Capabilities.HostServiceAdapter),
        ...HostServices.builtinAdapters,
      ]);
      // Every service the invocation serves is a provider in one stack, so the handler, and each of the bundle's own
      // operations and contracts it calls, gets a fresh context of what it declares.
      const providers: Service.AnyProvider[] = [
        ...HostProviders.providers,
        HostServices.operations({
          refreshWorkingSet: async () => serviceContainer?.refreshWorkingSet(),
          handlers: activation.operationHandlers,
          host: scope.operations,
          spaceId,
          conversation: scope.conversation,
          pid,
          idSeed: scope.idSeed,
        }),
        ...PluginService.providers(
          [...activation.operationHandlers, ...activation.serviceHandlers.values()],
          contracts,
        ),
        ...hostServices,
        ...capabilityProviders(
          activation.capabilities,
          hostServices.map((provider) => provider.tag.key),
        ),
      ];
      // Inside the try: it serializes the operation's schema, and a throw must still dispose the cancel listener.
      const func = wrapFunctionHandler(handler, {
        // Registering types needs a database, which exists only for a space-scoped invocation.
        types: spaceId === undefined ? undefined : [...activation.registeredTypes],
        registry,
        toolkits: [...activation.toolkits],
        registrySource: registry === undefined ? undefined : edgeRegistry(env, registry),
        // EDGE's hosted blob store, the default storage of the file backend every bundle is offered.
        blobBackends: FileStorage.blobBackends(env),
        // Another bundle's nested call passes the objects it holds by reference.
        resolveObjectReferences: true,
        // No `signal`: cancellation is cooperative, so a cancelled handler returns what it did (a sync, its cursor).
        services: {
          providers,
          roots: callRoots({
            spaceId,
            signal: cancellation.signal,
            agent: scope.agent,
            refresh: async () => serviceContainer?.refreshWorkingSet(),
          }),
        },
      });
      const made = await makeContext(env, scope, spaceId, serviceScope);
      serviceContainer = made.serviceContainer;
      const context = made.context;
      const output = await func.handler({
        context: { ...context, services: { ...context.services, traceService: trace.service } },
        data: request.input,
      });
      if (!callerOwnsEnvelopes) {
        trace.end(info, undefined);
      }
      return output;
    } catch (error) {
      if (!callerOwnsEnvelopes) {
        trace.end(info, error);
      }
      throw error;
    } finally {
      // First, before anything awaited: a pending `waitForCancel` pins the invocation until the isolate is killed, and
      // so does a verb still in flight on the session target (a forked `waitForCompletion`, a detached stream).
      cancellation.dispose();
      disposeStub(scope.agent);
      try {
        await EffectEx.runPromise(Scope.close(serviceScope, Exit.void));
      } finally {
        await trace.drain();
      }
    }
  };

  const invoke: Host['invoke'] = async (request, env, scope = {}) => {
    try {
      const activation = await getActivation();
      const operationKey = operationKeyName(request.operationKey);
      const handler = activation.operationHandlers.find(
        (entry) => operationKeyName(String(entry.meta.key)) === operationKey,
      );
      if (!handler) {
        throw new OperationNotFoundError({ context: { key: request.operationKey } });
      }
      return { ok: true, output: Output.encode(await run(activation, handler, operationKey, request, env, scope)) };
    } catch (error) {
      log.error('plugin operation failed', { operationKey: request.operationKey, error });
      return { ok: false, error: toFailure(error) };
    }
  };

  const callService: Host['callService'] = async (request, env, scope = {}) => {
    try {
      const activation = await getActivation();
      const handler = activation.serviceHandlers.get(request.service);
      if (!handler) {
        throw new ServiceNotFoundError({ context: { key: request.service } });
      }
      const reply = await run(
        activation,
        handler,
        request.service,
        { input: { member: request.member, payload: request.payload }, spaceId: request.spaceId },
        env,
        scope,
      );
      if (typeof reply !== 'object' || reply === null || !('value' in reply) || typeof reply.value !== 'string') {
        throw new Error(`The service ${request.service} returned no result for ${request.member}.`);
      }
      return { ok: true, value: reply.value };
    } catch (error) {
      log.error('plugin service call failed', { service: request.service, member: request.member, error });
      return { ok: false, error: toFailure(error) };
    }
  };

  return { describe, invoke, callService };
};

const toFailure = (error: unknown): PluginProtocol.Failure => ({
  code:
    error instanceof OperationNotFoundError
      ? 'operation-not-found'
      : error instanceof ServiceNotFoundError
        ? 'service-not-found'
        : error instanceof InvalidRequestError
          ? 'invalid-request'
          : 'failed',
  message: messageOf(error) ?? String(error),
  ...(error instanceof Error ? { name: error.name, stack: error.stack, encoded: ErrorCodec.encode(error) } : {}),
});

/**
 * Activates the plugins once per isolate.
 *
 * The settled activation is cached rather than the promise: a promise created in one request and settled after it
 * ended is dropped by workerd, so a later request must never await a foreign one. The in-flight promise is shared only
 * while a cold start runs, and is bounded so a dropped continuation turns into a retryable error.
 */
const memoizeActivation = (
  makePlugins: () => PluginActivation.Plugins,
  timeout: number,
): (() => Promise<PluginActivation.Activation>) => {
  let activation: PluginActivation.Activation | undefined;
  let pending: Promise<PluginActivation.Activation> | undefined;
  return async () => {
    if (activation !== undefined) {
      return activation;
    }
    pending ??= withTimeout(PluginActivation.activate(makePlugins()), timeout).then(
      (resolved) => {
        if (resolved.failures.length > 0) {
          log.warn('plugin modules failed to activate', { failures: resolved.failures });
        }
        activation = resolved;
        pending = undefined;
        return resolved;
      },
      (error) => {
        pending = undefined;
        throw error;
      },
    );
    return pending;
  };
};

/** The call roots {@link HostProviders} read: the call's space, cancellation and agent session. */
const callRoots = ({
  spaceId,
  signal,
  agent,
  refresh,
}: {
  spaceId: SpaceId | undefined;
  signal: AbortSignal;
  agent: PluginProtocol.AgentSession | undefined;
  refresh: () => Promise<void>;
}): EdgeServices.HostContext.Subset<EdgeServices.HostContext.CallTags> => {
  const { HostContext } = EdgeServices;
  let roots = HostContext.addIf(Context.empty(), HostContext.Abort, { signal });
  roots = HostContext.addIf(roots, HostContext.Space, spaceId === undefined ? undefined : { spaceId });
  roots = HostContext.addIf(roots, HostContext.AgentSession, agent);
  roots = HostContext.addIf(roots, HostContext.WorkingSetRefresh, { refresh });
  return roots;
};

const makeContext = async (
  env: PluginProtocol.Env,
  scope: PluginProtocol.InvocationScope,
  spaceId: SpaceId | undefined,
  serviceScope: Scope.Scope,
): Promise<{ context: FunctionProtocol.Context; serviceContainer?: ServiceContainer }> => {
  const { DATA_SERVICE, QUEUE_SERVICE, FUNCTIONS_AI_SERVICE } = env;
  if (DATA_SERVICE === undefined || QUEUE_SERVICE === undefined || FUNCTIONS_AI_SERVICE === undefined) {
    if (spaceId !== undefined) {
      throw new InvalidRequestError({
        message: 'A space-scoped invocation needs DATA_SERVICE, QUEUE_SERVICE and FUNCTIONS_AI_SERVICE',
      });
    }
    return { context: { services: { accessTokenService: scope.accessTokenService } } };
  }
  const serviceContainer = new ServiceContainer({}, DATA_SERVICE, QUEUE_SERVICE, FUNCTIONS_AI_SERVICE);
  const context = await createFunctionContext({
    serviceContainer,
    contextSpaceId: spaceId,
    serviceScope,
    accessTokenService: scope.accessTokenService,
    workingSetService: scope.workingSet,
  });
  return { context, serviceContainer };
};

/**
 * The primary's skills, which a skill bound by registry URI resolves through first, and its operation records, which
 * the tool resolver projects a skill's tools from. Every other plugin's come from EDGE's registry ({@link edgeRegistry}).
 */
const registryEntities = (activation: PluginActivation.Activation): Entity.Unknown[] => [
  // Made per invocation: `make()` mints ids, which workerd allows only inside a request.
  ...activation.skills.map((definition) => definition.make()),
  ...activation.operationHandlers.flatMap(operationRecord),
];

/**
 * EDGE's registry as the invocation registry's source, so a registry query or URI reaches whichever enabled plugin
 * publishes the entity; an EDGE that serves only `TYPE_REGISTRY` resolves types alone. The primary's entities, already
 * registered, win for a key both hold.
 */
const edgeRegistry = (env: PluginProtocol.Env, own: readonly Entity.Unknown[]): RegistrySource.Source | undefined => {
  if (env.REGISTRY !== undefined) {
    return RegistrySource.fromRegistry(env.REGISTRY, {
      skills: new Set(
        own.flatMap((entity) => (Obj.instanceOf(Skill.Skill, entity) ? keyOf(Skill.getKey(entity)) : [])),
      ),
      operations: new Set(
        own.flatMap((entity) =>
          Obj.instanceOf(Operation.PersistentOperation, entity) ? keyOf(Operation.getKey(entity)) : [],
        ),
      ),
    });
  }
  return env.TYPE_REGISTRY === undefined ? undefined : { resolve: TypeSource.fromRegistry(env.TYPE_REGISTRY) };
};

/** A registry key without the `dxn:` prefix, or none. */
const keyOf = (key: string | undefined): string[] => (key === undefined ? [] : [RegistrySource.bareKey(key)]);

/**
 * An operation's registry record, as `registry-sync` publishes it: none for a `skipRegistry` operation, which is hidden
 * from agents, or for one whose schema cannot be serialized, which would otherwise fail every invocation.
 */
const operationRecord = (handler: Operation.WithHandler<Operation.Definition.Any>): Operation.PersistentOperation[] => {
  if (handler.meta.skipRegistry) {
    return [];
  }
  try {
    // Built from typed definitions, so schema validation would only re-check the compiler.
    return [Operation.serialize(handler, { skipValidation: true })];
  } catch (error) {
    log.warn('operation not registered: its schema cannot be serialized', { key: handler.meta.key, error });
    return [];
  }
};

/**
 * The plugins' capability manager, which operations that read contributed capabilities require, and the machines the
 * plugins contribute (EDGE has no host of its own), unless EDGE serves the invocation a `MachineService` of its own.
 */
const capabilityProviders = (
  capabilities: CapabilityManager.CapabilityManager,
  served: readonly string[],
): Service.AnyProvider[] => [
  Service.provide(Capability.Service, {
    lifecycle: 'application',
    make: () => Layer.succeed(Capability.Service, capabilities),
  }),
  ...(served.includes(MachineService.MachineService.key)
    ? []
    : [
        Service.provide(MachineService.MachineService, {
          lifecycle: 'application',
          make: () => MachineService.layer(capabilities.getAll(Capabilities.MachineProvider)),
        }),
      ]),
];

const withTimeout = <T>(promise: Promise<T>, timeout: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Plugin activation timed out after ${timeout}ms`)), timeout);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

/** Releases a Workers RPC stub the invocation was passed; a plain object (a test's fake) has nothing to release. */
const disposeStub = (stub: object | undefined): void => {
  const dispose = stub !== undefined && Symbol.dispose in stub ? stub[Symbol.dispose] : undefined;
  if (typeof dispose === 'function') {
    dispose.call(stub);
  }
};
