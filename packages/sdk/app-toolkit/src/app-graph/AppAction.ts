//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Function from 'effect/Function';

import * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import type * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as Operation from '@dxos/compute/Operation';

/** What an action may require; everything else must already be provided. */
export type Services = Operation.Service | Capability.Service;

/** An app-graph action node, or the Effect-returning function such a node carries. */
export type Runnable = AppGraphNode.Action | AppGraphNode.ActionData<Services>;

export type RunContext = {
  invoker: Operation.OperationService;
  capabilities: CapabilityManager.CapabilityManager;
};

/**
 * The action's Effect with {@link Services} and, for a graph node, the context captured when its extension
 * was created, provided.
 */
export const provide = (
  action: Runnable,
  { invoker, capabilities }: RunContext,
  params: AppGraphNode.InvokeProps = {},
): Effect.Effect<unknown, Error> => {
  const data: AppGraphNode.ActionData<Services> = typeof action === 'function' ? action : action.data;
  const context = typeof action === 'function' ? undefined : action._actionContext;
  return data(params).pipe(
    Effect.provideService(Operation.Service, invoker),
    Effect.provideService(Capability.Service, capabilities),
    context ? Effect.provide(context) : Function.identity,
  );
};
