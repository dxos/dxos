//
// Copyright 2025 DXOS.org
//

import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import type * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppAction from '@dxos/app-toolkit/AppAction';
import type * as Operation from '@dxos/compute/Operation';
import * as EffectEx from '@dxos/effect/EffectEx';

/**
 * Run an action with required layers: Operation.Service, Capability.Service, and captured context.
 * @param invoker The operation invoker to use for Operation.Service.
 * @param capabilityManager The capability manager for Capability.Service.
 * @param action The action to execute.
 * @param params Parameters to pass to the action.
 */
export const runAction = async (
  invoker: Operation.OperationService,
  capabilityManager: CapabilityManager.CapabilityManager,
  action: AppGraphNode.Action,
  params: AppGraphNode.InvokeProps = {},
): Promise<void> => {
  await EffectEx.runAndForwardErrors(AppAction.provide(action, { invoker, capabilities: capabilityManager }, params));
};
