//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Schema from 'effect/Schema';
import * as Scope from 'effect/Scope';

import * as Plugin from '@dxos/app-framework/Plugin';
import * as PluginManifest from '@dxos/app-framework/PluginManifest';
import { wrapFunctionHandler } from '@dxos/compute-runtime/protocol';
import * as Operation from '@dxos/compute/Operation';
import * as Trace from '@dxos/compute/Trace';
import * as EffectEx from '@dxos/effect/EffectEx';
import { BaseError, messageOf } from '@dxos/errors';
import { ServiceContainer, createFunctionContext } from '@dxos/functions-runtime-cloudflare';
import { DXN, EntityId, SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { ErrorCodec, type FunctionProtocol, PluginProtocol } from '@dxos/protocols';

import * as FileStorage from './FileStorage.ts';
import * as HostServices from './HostServices.ts';
import * as InvocationRegistry from './InvocationRegistry.ts';
import * as Output from './Output.ts';
import * as PluginActivation from './PluginActivation.ts';
import * as PluginCatalog from './PluginCatalog.ts';
import * as PluginProcess from './PluginProcess.ts';
import * as RequestContext from './RequestContext.ts';
import * as ServiceStack from './ServiceStack.ts';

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
  /** Hosts one of the primary's durable processes in the Durable Object facet `state` belongs to. */
  processFacet(state: DurableObjectState, env: PluginProtocol.Env): PluginProtocol.ProcessFacet;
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
 * The routers an invocation's calls go through: `COMPUTE` and `SERVICE_BROKER` where EDGE binds them (EDGE spec D-14),
 * each call carrying the invocation's context; else the call scope's own, from an EDGE that predates them.
 */
const stackScope = async (
  env: PluginProtocol.Env,
  scope: PluginProtocol.InvocationScope,
  spaceId: string | undefined,
): Promise<ServiceStack.Scope> => {
  const context: PluginProtocol.InvocationContext = {
    origin: scope.origin,
    caller: scope.caller,
    runId: scope.runId,
    traceSink: scope.traceSink,
    accessTokenService: scope.accessTokenService,
    workingSet: scope.workingSet,
    agent: scope.agent,
  };
  const broker = env.SERVICE_BROKER;
  return {
    agent: scope.agent,
    conversation: scope.conversation,
    idSeed: scope.idSeed,
    context,
    operations: env.COMPUTE ?? scope.operations,
    ...(broker === undefined
      ? { services: scope.services, contracts: scope.contracts }
      : {
          services: await HostServices.bind(broker, {
            ...context,
            ...(spaceId === undefined ? {} : { spaceId }),
            ...(scope.conversation === undefined ? {} : { conversation: scope.conversation }),
          }),
          contracts: HostServices.contracts(broker),
        }),
  };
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
    const registry = spaceId === undefined ? undefined : InvocationRegistry.registryEntities(activation);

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
      const services = ServiceStack.make({
        activation,
        scope: await stackScope(env, scope, spaceId),
        spaceId,
        pid,
        signal: cancellation.signal,
        refreshWorkingSet: async () => serviceContainer?.refreshWorkingSet(),
        operations: true,
      });
      // Inside the try: it serializes the operation's schema, and a throw must still dispose the cancel listener.
      const func = wrapFunctionHandler(handler, {
        // Registering types needs a database, which exists only for a space-scoped invocation.
        types: spaceId === undefined ? undefined : [...activation.registeredTypes],
        registry,
        toolkits: [...activation.toolkits],
        registrySource: registry === undefined ? undefined : InvocationRegistry.edgeRegistry(env, registry),
        // EDGE's hosted blob store, the default storage of the file backend every bundle is offered.
        blobBackends: FileStorage.blobBackends(env),
        // Another bundle's nested call passes the objects it holds by reference.
        resolveObjectReferences: true,
        // No `signal`: cancellation is cooperative, so a cancelled handler returns what it did (a sync, its cursor).
        services,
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

  const processFacet: Host['processFacet'] = (state, env) => PluginProcess.make(getActivation, state, env);

  return { describe, invoke, callService, processFacet };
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
const makeContext = async (
  env: PluginProtocol.Env,
  scope: PluginProtocol.InvocationScope,
  spaceId: SpaceId | undefined,
  serviceScope: Scope.Scope,
): Promise<{ context: FunctionProtocol.Context; serviceContainer?: ServiceContainer }> => {
  const { DATA_SERVICE, QUEUE_SERVICE, AI_SERVICE, CREDENTIALS_SERVICE } = env;
  // The `env` binding where EDGE binds it (EDGE spec D-5); the call scope's from an EDGE that predates it.
  const accessTokenService =
    CREDENTIALS_SERVICE !== undefined && spaceId !== undefined
      ? HostServices.credentials(CREDENTIALS_SERVICE, spaceId)
      : scope.accessTokenService;
  if (DATA_SERVICE === undefined || QUEUE_SERVICE === undefined || AI_SERVICE === undefined) {
    if (spaceId !== undefined) {
      throw new InvalidRequestError({
        message: 'A space-scoped invocation needs DATA_SERVICE, QUEUE_SERVICE and AI_SERVICE',
      });
    }
    return { context: { services: { accessTokenService } } };
  }
  const serviceContainer = new ServiceContainer({}, DATA_SERVICE, QUEUE_SERVICE, AI_SERVICE);
  const context = await createFunctionContext({
    serviceContainer,
    contextSpaceId: spaceId,
    serviceScope,
    accessTokenService,
    workingSetService: scope.workingSet,
  });
  return { context, serviceContainer };
};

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
