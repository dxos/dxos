//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import { EdgeServices } from '@dxos/compute-runtime';
import * as Process from '@dxos/compute/Process';
import type * as Service from '@dxos/compute/Service';
import { type SpaceId } from '@dxos/keys';
import { type PluginProtocol } from '@dxos/protocols';

import * as HostServices from './HostServices.ts';
import * as InvocationRegistry from './InvocationRegistry.ts';
import type * as PluginActivation from './PluginActivation.ts';
import * as PluginService from './PluginService.ts';
import * as HostProviders from './services/index.ts';
import { scriptHost } from './services/script-host.ts';

/**
 * What EDGE hands the bundle for one invocation, or for one process's life in a facet: the routers its calls go
 * through, and what each call carries from the invocation.
 */
export type Scope = Pick<
  PluginProtocol.InvocationScope,
  'services' | 'operations' | 'contracts' | 'agent' | 'conversation' | 'idSeed'
> & {
  readonly context?: PluginProtocol.InvocationContext;
};

export type Options = {
  readonly activation: PluginActivation.Activation;
  readonly scope: Scope;
  readonly spaceId: SpaceId | undefined;
  /** The invocation or process the stack serves; a nested call through EDGE names it as its parent. */
  readonly pid: string;
  readonly signal: AbortSignal;
  /** Re-reads the space after another bundle's operation wrote to it. */
  readonly refreshWorkingSet: () => Promise<void>;
  /**
   * Whether the stack provides `Operation.Service`; off in a process facet, whose process runtime invokes operations
   * through its own handler set.
   */
  readonly operations: boolean;
};

/**
 * The services a bundle serves, as one provider stack over the call's roots: the same for an invocation of its
 * operations and for a process it hosts, so each handler gets a fresh context of what it declares wherever it runs.
 */
export const make = ({
  activation,
  scope,
  spaceId,
  pid,
  signal,
  refreshWorkingSet,
  operations,
}: Options): EdgeServices.Extension => {
  const pluginAdapters = activation.capabilities.getAll(Capabilities.HostServiceAdapter);
  // A call with a session gets the process manager that names it as its current process, unless a plugin serves its own.
  const sessionManager =
    scope.agent !== undefined && !pluginAdapters.some(({ service }) => service === Process.ManagerService.key);
  const hostServices = HostServices.providers(scope.services, [
    ...pluginAdapters,
    ...HostServices.builtinAdapters,
  ]).filter((provider) => !(sessionManager && provider.tag.key === Process.ManagerService.key));
  const providers: Service.AnyProvider[] = [
    ...HostProviders.providers,
    ...(sessionManager ? [HostProviders.processManager(pid)] : []),
    ...(operations
      ? [
          HostServices.operations({
            refreshWorkingSet,
            handlers: activation.operationHandlers,
            host: scope.operations,
            spaceId,
            conversation: scope.conversation,
            pid,
            idSeed: scope.idSeed,
            ...(scope.context === undefined ? {} : { context: scope.context }),
          }),
        ]
      : []),
    ...PluginService.providers([...activation.operationHandlers, ...activation.serviceHandlers.values()], {
      local: activation.serviceHandlers,
      host: scope.contracts,
      spaceId,
      conversation: scope.conversation,
      pid,
      idSeed: scope.idSeed,
      ...(scope.context === undefined ? {} : { context: scope.context }),
    }),
    ...hostServices,
    ...scriptHost(scope.operations, refreshWorkingSet),
    ...InvocationRegistry.capabilityProviders(
      activation.capabilities,
      hostServices.map((provider) => provider.tag.key),
    ),
  ];
  return {
    providers,
    roots: roots({
      spaceId,
      signal,
      agent: scope.agent,
      processes: HostServices.processManagerHost(scope.services),
      refresh: refreshWorkingSet,
    }),
  };
};

const roots = ({
  spaceId,
  signal,
  agent,
  processes,
  refresh,
}: {
  spaceId: SpaceId | undefined;
  signal: AbortSignal;
  agent: PluginProtocol.AgentService | undefined;
  processes: Capabilities.HostServiceProxy | undefined;
  refresh: () => Promise<void>;
}): EdgeServices.HostContext.Subset<EdgeServices.HostContext.CallTags> => {
  const { HostContext } = EdgeServices;
  let context = HostContext.addIf(Context.empty(), HostContext.Abort, { signal });
  context = HostContext.addIf(context, HostContext.Space, spaceId === undefined ? undefined : { spaceId });
  context = HostContext.addIf(context, HostContext.AgentService, agent);
  context = HostContext.addIf(context, HostContext.ProcessManagerHost, processes);
  context = HostContext.addIf(context, HostContext.WorkingSetRefresh, { refresh });
  return context;
};
