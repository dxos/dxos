//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';

import { type SpaceId } from '@dxos/keys';
import { type PluginProtocol } from '@dxos/protocols';

/**
 * The root inputs every EDGE service provider is built from, as tags: each host (a plugin bundle's isolate, a process
 * Durable Object) fills them its own way, and providers require only these tags or other providers, so one provider
 * list serves every host. A field the host lacks is left out of the context rather than provided as `undefined`, so a
 * provider requiring it is inactive instead of failing at its first call.
 */

type Env = PluginProtocol.Env;

type Scope = PluginProtocol.InvocationScope;

//
// Application: the worker's bindings, the same for every space and caller.
//

/** `DATA_SERVICE`: ECHO documents of every space. */
export class DataBinding extends Context.Service<DataBinding, NonNullable<Env['DATA_SERVICE']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/DataBinding',
) {}

/** `QUEUE_SERVICE`: feeds of every space. */
export class QueueBinding extends Context.Service<QueueBinding, NonNullable<Env['QUEUE_SERVICE']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/QueueBinding',
) {}

/** `FUNCTIONS_AI_SERVICE`: the model provider proxy. */
export class AiBinding extends Context.Service<AiBinding, NonNullable<Env['FUNCTIONS_AI_SERVICE']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/AiBinding',
) {}

/** `BLOB_SERVICE`: the hosted blob store. */
export class BlobBinding extends Context.Service<BlobBinding, NonNullable<Env['BLOB_SERVICE']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/BlobBinding',
) {}

/** `REGISTRY`: what the enabled plugins publish. */
export class RegistryBinding extends Context.Service<RegistryBinding, NonNullable<Env['REGISTRY']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/RegistryBinding',
) {}

//
// Call: what differs between two calls to the same host, sent with each call.
//

/** The space the call runs in. */
export class Space extends Context.Service<Space, { readonly spaceId: SpaceId }>()(
  '@dxos/functions-runtime-cloudflare/HostContext/Space',
) {}

/** Mints the caller's credentials, bound to this caller and space. */
export class AccessTokens extends Context.Service<AccessTokens, NonNullable<Scope['accessTokenService']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/AccessTokens',
) {}

/** The identity the call acts for; absent for a trigger or a process turn. */
export class Caller extends Context.Service<Caller, NonNullable<Scope['caller']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/Caller',
) {}

/** The agent turn's chat or feed, and the conversation a channel reply goes back to when it differs. */
export class Conversation extends Context.Service<
  Conversation,
  { readonly conversation: string; readonly origin?: string }
>()('@dxos/functions-runtime-cloudflare/HostContext/Conversation') {}

/** Where the call's trace messages go, and the ids they are stamped with. */
export class TraceTarget extends Context.Service<
  TraceTarget,
  Pick<Scope, 'pid' | 'parentPid' | 'runId'> & { readonly sink: NonNullable<Scope['traceSink']> }
>()('@dxos/functions-runtime-cloudflare/HostContext/TraceTarget') {}

/** Resolves when the caller cancels the call. */
export class CancellationSignal extends Context.Service<CancellationSignal, NonNullable<Scope['cancellation']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/CancellationSignal',
) {}

/** Services only EDGE holds, bound to this call's space, caller and conversation. */
export class HostServices extends Context.Service<HostServices, NonNullable<Scope['services']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/HostServices',
) {}

/** Runs an operation this host does not handle, re-entering EDGE's router. */
export class OperationHost extends Context.Service<OperationHost, NonNullable<Scope['operations']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/OperationHost',
) {}

/** Calls a contract another plugin provides, re-entering EDGE's service router. */
export class ContractHost extends Context.Service<ContractHost, NonNullable<Scope['contracts']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/ContractHost',
) {}

/** The caller's working set, which the call's database opens from. */
export class WorkingSet extends Context.Service<WorkingSet, NonNullable<Scope['workingSet']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/WorkingSet',
) {}

/** `Agent.Service` for the conversation, served by the process that hosts the session. */
export class AgentSession extends Context.Service<AgentSession, NonNullable<Scope['agent']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/AgentSession',
) {}

/** TEST-ONLY. Pins the ids the call mints. */
export class IdSeed extends Context.Service<IdSeed, NonNullable<Scope['idSeed']>>()(
  '@dxos/functions-runtime-cloudflare/HostContext/IdSeed',
) {}

export type ApplicationTags = DataBinding | QueueBinding | AiBinding | BlobBinding | RegistryBinding;

export type CallTags =
  | Space
  | AccessTokens
  | Caller
  | Conversation
  | TraceTarget
  | CancellationSignal
  | HostServices
  | OperationHost
  | ContractHost
  | WorkingSet
  | AgentSession
  | IdSeed;

/**
 * A context holding some of `Tags`, so it promises none of them statically: hosts hand it to `ServiceBroker.fromContext`,
 * which looks each tag up when a provider requires it.
 */
export type Subset<_Tags> = Context.Context<never>;

const addIf = <Self, Shape>(
  context: Context.Context<never>,
  tag: Context.Key<Self, Shape>,
  value: Shape | undefined,
): Context.Context<never> => (value === undefined ? context : Context.add(context, tag, value));

/** The application tags a worker's `env` holds; a binding it lacks is left out. */
export const fromEnv = (env: Env): Subset<ApplicationTags> => {
  let context: Context.Context<never> = Context.empty();
  context = addIf(context, DataBinding, env.DATA_SERVICE);
  context = addIf(context, QueueBinding, env.QUEUE_SERVICE);
  context = addIf(context, AiBinding, env.FUNCTIONS_AI_SERVICE);
  context = addIf(context, BlobBinding, env.BLOB_SERVICE);
  context = addIf(context, RegistryBinding, env.REGISTRY);
  return context;
};

/** The call tags an invocation scope holds; a field it lacks is left out. */
export const fromScope = (scope: Scope, spaceId: SpaceId | undefined): Subset<CallTags> => {
  let context: Context.Context<never> = Context.empty();
  context = addIf(context, Space, spaceId === undefined ? undefined : { spaceId });
  context = addIf(context, AccessTokens, scope.accessTokenService);
  context = addIf(context, Caller, scope.caller);
  context = addIf(
    context,
    Conversation,
    scope.conversation === undefined
      ? undefined
      : { conversation: scope.conversation, ...(scope.origin === undefined ? {} : { origin: scope.origin }) },
  );
  context = addIf(
    context,
    TraceTarget,
    scope.traceSink === undefined
      ? undefined
      : { sink: scope.traceSink, pid: scope.pid, parentPid: scope.parentPid, runId: scope.runId },
  );
  context = addIf(context, CancellationSignal, scope.cancellation);
  context = addIf(context, HostServices, scope.services);
  context = addIf(context, OperationHost, scope.operations);
  context = addIf(context, ContractHost, scope.contracts);
  context = addIf(context, WorkingSet, scope.workingSet);
  context = addIf(context, AgentSession, scope.agent);
  context = addIf(context, IdSeed, scope.idSeed);
  return context;
};
