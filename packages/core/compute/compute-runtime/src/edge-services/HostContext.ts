//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import type * as Effect from 'effect/Effect';

import { type OpaqueToolkit } from '@dxos/ai';
import { type DatabaseImpl, type EchoClient } from '@dxos/echo-client';
import { type SpaceId } from '@dxos/keys';
import { type EdgeFunctionEnv, type FunctionProtocol, type PluginProtocol, type TraceProtocol } from '@dxos/protocols';

/**
 * The root inputs EDGE's service providers are built from, as tags: each host (a plugin bundle's isolate, a process
 * Durable Object) fills them its own way, and the providers in this directory read only these tags or each other, so
 * one provider list serves every host with the same types. A root the host lacks is left out of the context rather
 * than provided as `undefined`; the provider reading it then falls back to its service's `notAvailable` form.
 */

//
// Connection: what the host opened for this call or process.
//

/** The ECHO client connected to the host's data, query and feed services. */
export class EchoSession extends Context.Service<EchoSession, { readonly client: EchoClient }>()(
  '@dxos/compute-runtime/HostContext/EchoSession',
) {}

/** The database of the space the call runs in, open on the host's data service. */
export class SpaceDatabase extends Context.Service<SpaceDatabase, { readonly db: DatabaseImpl }>()(
  '@dxos/compute-runtime/HostContext/SpaceDatabase',
) {}

/** The model provider proxy (`AI_SERVICE`). */
export class AiProxy extends Context.Service<AiProxy, EdgeFunctionEnv.FunctionsAiService>()(
  '@dxos/compute-runtime/HostContext/AiProxy',
) {}

/** Mints the caller's credentials, bound to this caller and space. */
export class AccessTokens extends Context.Service<AccessTokens, EdgeFunctionEnv.AccessTokenService>()(
  '@dxos/compute-runtime/HostContext/AccessTokens',
) {}

/** Invokes deployed operations by their `deployedId`. */
export class FunctionsRouter extends Context.Service<FunctionsRouter, EdgeFunctionEnv.FunctionsService>()(
  '@dxos/compute-runtime/HostContext/FunctionsRouter',
) {}

/** Receives the call's trace events. */
export class TraceWriter extends Context.Service<TraceWriter, TraceProtocol.TraceService>()(
  '@dxos/compute-runtime/HostContext/TraceWriter',
) {}

/** The toolkits the host offers the call's agents. */
export class Toolkits extends Context.Service<Toolkits, readonly OpaqueToolkit.OpaqueToolkit[]>()(
  '@dxos/compute-runtime/HostContext/Toolkits',
) {}

//
// Call: what a bundle's host is handed with each call (`PluginProtocol.InvocationScope`).
//

/** The space the call runs in. */
export class Space extends Context.Service<Space, { readonly spaceId: SpaceId }>()(
  '@dxos/compute-runtime/HostContext/Space',
) {}

/** Aborts when the caller cancels the call. */
export class Abort extends Context.Service<Abort, { readonly signal: AbortSignal }>()(
  '@dxos/compute-runtime/HostContext/Abort',
) {}

/** The agent session the call works for, served by the EDGE process that hosts it. */
export class AgentService extends Context.Service<AgentService, PluginProtocol.AgentService>()(
  '@dxos/compute-runtime/HostContext/AgentService',
) {}

/**
 * EDGE's process manager in the call's space, as the broker serves it (`Process.ManagerService`'s key), each method one
 * call to EDGE: what the bundle's `Agent.Service` drives the processes of its sessions through (EDGE spec D-24).
 */
export class ProcessManagerHost extends Context.Service<
  ProcessManagerHost,
  Readonly<Record<string, (...args: readonly unknown[]) => Effect.Effect<unknown, Error>>>
>()('@dxos/compute-runtime/HostContext/ProcessManagerHost') {}

/** Brings the call's documents up to date with EDGE, after another call may have written them. */
export class WorkingSetRefresh extends Context.Service<WorkingSetRefresh, { readonly refresh: () => Promise<void> }>()(
  '@dxos/compute-runtime/HostContext/WorkingSetRefresh',
) {}

/**
 * A context holding some of `_Tags`, so it promises none of them statically: the providers read each with
 * `Effect.serviceOption`, and `LayerStack` hands the context to them as its ambient services.
 */
export type Subset<_Tags> = Context.Context<never>;

export type ConnectionTags =
  | EchoSession
  | SpaceDatabase
  | AiProxy
  | AccessTokens
  | FunctionsRouter
  | TraceWriter
  | Toolkits;

export type CallTags = Space | Abort | AgentService | ProcessManagerHost | WorkingSetRefresh;

/** Adds `value` under `tag` unless it is undefined. */
export const addIf = <Self, Shape>(
  context: Context.Context<never>,
  tag: Context.Key<Self, Shape>,
  value: Shape | undefined,
): Context.Context<never> => (value === undefined ? context : Context.add(context, tag, value));

/** The connection tags of an open function context; what it lacks is left out. */
export const fromFunctionContext = ({
  context,
  client,
  db,
  toolkits,
}: {
  readonly context: FunctionProtocol.Context;
  readonly client?: EchoClient;
  readonly db?: DatabaseImpl;
  readonly toolkits?: readonly OpaqueToolkit.OpaqueToolkit[];
}): Subset<ConnectionTags> => {
  let roots: Context.Context<never> = Context.empty();
  roots = addIf(roots, EchoSession, client === undefined ? undefined : { client });
  roots = addIf(roots, SpaceDatabase, db === undefined ? undefined : { db });
  roots = addIf(roots, AiProxy, context.services.functionsAiService);
  roots = addIf(roots, AccessTokens, context.services.accessTokenService);
  roots = addIf(roots, FunctionsRouter, context.services.functionsService);
  roots = addIf(roots, TraceWriter, context.services.traceService);
  roots = addIf(roots, Toolkits, toolkits);
  return roots;
};
