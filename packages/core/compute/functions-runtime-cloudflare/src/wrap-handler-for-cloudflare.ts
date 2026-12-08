//
// Copyright 2024 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';

import type * as JsonSchema from '@dxos/echo/JsonSchema';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';
import { EdgeResponse, makeInProcessClient } from '@dxos/protocols';
import type { EdgeFunctionEnv, FunctionProtocol, TraceProtocol, WorkingSetService } from '@dxos/protocols';
import { DataService, FeedService, QueryService } from '@dxos/protocols/rpc';

import { ServiceContainer } from './internal/index.ts';
import { FUNCTION_ROUTE_HEADER, type FunctionMetadata, FunctionRouteValue } from './types.ts';

/**
 * Wraps a user function in a Cloudflare-compatible handler.
 */
export const wrapHandlerForCloudflare = (func: FunctionProtocol.Func): ExportedHandlerFetchHandler<any> => {
  return async (request: Request, env: EdgeFunctionEnv.Env): Promise<Response> => {
    // TODO(dmaretskyi): Should theÓ scope name reflect the function name?
    // TODO(mykola): Wrap in withCleanAutomergeWasmState;
    // TODO(mykola): Wrap in withNewExecutionContext;
    // Meta route is used to get the input schema of the function by the functions service.
    if (request.headers.get(FUNCTION_ROUTE_HEADER) === FunctionRouteValue.Meta) {
      return handleFunctionMetaCall(func, request);
    }

    try {
      const spaceId = new URL(request.url).searchParams.get('spaceId');
      if (spaceId) {
        if (!SpaceId.isValid(spaceId)) {
          return new Response('Invalid spaceId', { status: 400 });
        }
      }

      const serviceContainer = new ServiceContainer({}, env.DATA_SERVICE, env.QUEUE_SERVICE, env.FUNCTIONS_AI_SERVICE);
      // The bridged in-process rpc clients live for the duration of a single invocation.
      const serviceScope = Effect.runSync(Scope.make());
      const trace = env.TRACE_SERVICE && forwardTrace(env.TRACE_SERVICE);
      try {
        const context = await createFunctionContext({
          serviceContainer,
          contextSpaceId: spaceId as SpaceId | undefined,
          serviceScope,
          accessTokenService: env.ACCESS_TOKEN_SERVICE,
        });

        return EdgeResponse.success(
          await invokeFunction(
            func,
            { ...context, services: { ...context.services, traceService: trace?.service } },
            request,
          ),
        );
      } finally {
        await trace?.drain();
        await EffectEx.runPromise(Scope.close(serviceScope, Exit.void));
      }
    } catch (error: any) {
      log.error('error invoking function', { error, stack: error.stack });
      return EdgeResponse.failure({
        message: error?.message ?? 'Internal error',
        error,
      });
    }
  };
};

/**
 * Tracks the writes to the invocation's trace: `env.TRACE_SERVICE` is an RPC stub valid only for this call, so a write
 * still in flight when the call returns would be lost.
 */
export const forwardTrace = (target: TraceProtocol.TraceService) => {
  const pending = new Set<Promise<void>>();
  const service: TraceProtocol.TraceService = {
    write: (events) => {
      const write: Promise<void> = Promise.resolve(target.write(events))
        .catch((error) => log.warn('trace write failed', { error }))
        .finally(() => pending.delete(write));
      pending.add(write);
    },
  };
  return { service, drain: () => Promise.all(pending).then(() => undefined) };
};

const invokeFunction = async (func: FunctionProtocol.Func, context: FunctionProtocol.Context, request: Request) => {
  // TODO(dmaretskyi): For some reason requests get wrapped like this.
  const { data } = await decodeRequest(request);

  return func.handler({
    context,
    data,
  });
};

const decodeRequest = async (request: Request) => {
  const {
    data: { bodyText, ...rest },
    trigger,
  } = (await request.json()) as any;

  if (!bodyText) {
    return { data: rest, trigger };
  }

  // Webhook passed body as bodyText. Use it as function input if a well-formatted JSON
  // TODO: better trigger input mapping
  try {
    const data = JSON.parse(bodyText);
    return { data, trigger: { ...trigger, ...rest } };
  } catch (err) {
    log.catch(err);
    return { data: { bodyText, ...rest } };
  }
};

const handleFunctionMetaCall = (functionDefinition: FunctionProtocol.Func, request: Request): Response => {
  const response: FunctionMetadata = {
    key: functionDefinition.meta.key,
    name: functionDefinition.meta.name,
    description: functionDefinition.meta.description,
    inputSchema: functionDefinition.meta.inputSchema as JsonSchema.JsonSchema | undefined,
    outputSchema: functionDefinition.meta.outputSchema as JsonSchema.JsonSchema | undefined,
  };

  return new Response(JSON.stringify(response), {
    headers: {
      'Content-Type': 'application/json',
    },
  });
};

export const createFunctionContext = async ({
  serviceContainer,
  contextSpaceId,
  serviceScope,
  accessTokenService,
  workingSetService,
}: {
  serviceContainer: ServiceContainer;
  contextSpaceId: SpaceId | undefined;
  serviceScope: Scope.Scope;
  accessTokenService?: EdgeFunctionEnv.AccessTokenService;
  /** The caller's working set; see `FunctionProtocol.Context`. */
  workingSetService?: WorkingSetService;
}): Promise<FunctionProtocol.Context> => {
  // Phase marks: on Workers `Date.now()` advances only across I/O, so a span here is zero-length
  // while these deltas are real.
  const startedAt = Date.now();
  const services = await serviceContainer.createServices();
  const servicesAt = Date.now();
  // Bridge the host Handlers to the effect-rpc client surface in-process (no wire hop), matching the
  // client shape consumers expect.
  const [dataService, queryService, queueService] = await EffectEx.runPromise(
    Effect.all([
      makeInProcessClient(DataService.Rpcs, services.dataService),
      makeInProcessClient(QueryService.Rpcs, services.queryService),
      makeInProcessClient(FeedService.Rpcs, services.queueService),
    ]).pipe(Effect.provideService(Scope.Scope, serviceScope)),
  );
  const clientsAt = Date.now();

  let spaceKey: string | undefined;
  let rootUrl: string | undefined;
  if (contextSpaceId) {
    const meta = await serviceContainer.getSpaceMeta(contextSpaceId);
    if (!meta) {
      throw new Error(`Space not found: ${contextSpaceId}`);
    }
    spaceKey = meta.spaceKey;
    invariant(!meta.rootDocumentId.startsWith('automerge:'));
    rootUrl = `automerge:${meta.rootDocumentId}`;
  }
  log.info('function context timing', {
    spaceId: contextSpaceId,
    servicesMs: servicesAt - startedAt,
    clientsMs: clientsAt - servicesAt,
    spaceMetaMs: Date.now() - clientsAt,
  });

  return {
    services: {
      dataService,
      queryService,
      queueService,
      functionsAiService: services.functionsAiService,
      accessTokenService,
      workingSetService,
    },
    spaceId: contextSpaceId,
    spaceKey,
    spaceRootUrl: rootUrl,
  };
};
