//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { AgentService as AgentServiceRuntime } from '@dxos/agent-runtime';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import * as Service from '@dxos/compute/Service';
import { Obj, Registry } from '@dxos/echo';
import { Principal } from '@dxos/permission';
import * as ConnectorSpec from '@dxos/plugin-connector/ConnectorSpec';
import * as RoutineCapabilities from '@dxos/plugin-routine/RoutineCapabilities';

import { AssistantCapabilities, AssistantEvents, AssistantOptions, SessionAspects } from '#types';

import { consentLayerSpec } from '../util/consent.ts';
import { makeSessionOptions } from '../util/sessions.ts';
import { resolveTurnProducer } from './turn-producers.ts';

//
// Capability Module
//
// Owns the application-affinity {@link AgentService} layer for process-backed agents.
//

const makeAgentServiceSpec = (
  plugins: Plugin.Service['Service'],
  codeModeTurnProducer: AssistantOptions.AssistantPluginOptions['codeModeTurnProducer'],
) =>
  Service.provide(Agent.Service, {
    lifecycle: 'application',
    // Declared, not read optionally: a tag this spec does not require is never in its context. The
    // manager spans the local and remote runtimes; plugin-routine contributes it for every stack.
    requires: [Process.ManagerService, Capability.Service, Registry.Service],
    make: () =>
      Layer.unwrap(
        Effect.gen(function* () {
          // Optional supervisor behaviour, contributed by a plugin that knows the agent/plan model.
          const strategies = yield* Capability.getAll(RoutineCapabilities.AgentDelegationStrategy);
          const manager = yield* Capability.Service;
          const registry = yield* Registry.Service;
          const codeMode = codeModeTurnProducer?.(manager);
          return AgentServiceRuntime.layer({
            // The skills and toolkits a session runs with ride this event, and nothing else fires it for an event sent
            // before any assistant UI has opened.
            onStart: plugins.activate(AssistantEvents.Start).pipe(Effect.orDie, Effect.asVoid),
            ...makeSessionOptions(manager, registry),
            delegationStrategy: strategies[0],
            // Read at each delegation, as a plugin can be enabled after the service is built.
            aspects: () => manager.getAll(AssistantCapabilities.SessionAspect),
            makeTurnProducer: (options) => resolveTurnProducer(manager, codeMode)(options),
            processes: () => manager.getAll(AssistantCapabilities.SessionProcess),
            // Read when a process spawns, so the setting applies to agents started after it changes.
            threading: () => {
              const [settings] = manager.getAll(AssistantCapabilities.Settings);
              const [registry] = manager.getAll(Capabilities.AtomRegistry);
              const values = settings && registry?.get(settings);
              if (!values?.parallelThreads) {
                return undefined;
              }
              const shared = new Set(values.parallelThreadAgents ?? []);
              const tenants = manager
                .getAll(AssistantCapabilities.Agent)
                .filter((agent) => shared.has(agent.id))
                .map((agent) => ({ name: agent.id, makeTurnProducer: agent.makeTurnProducer }));
              return { limit: values.parallelThreadLimit, ...(tenants.length > 0 ? { tenants } : {}) };
            },
            // Read when a process spawns, as threading is.
            extensions: () => {
              const [settings] = manager.getAll(AssistantCapabilities.Settings);
              const [registry] = manager.getAll(Capabilities.AtomRegistry);
              const values = settings && registry?.get(settings);
              return {
                steps: values?.steps ?? false,
                supervisor: values?.supervisor ?? false,
                contributed: manager.getAll(AssistantCapabilities.HarnessExtension),
              };
            },
            hooks: () => manager.getAll(AppCapabilities.HookDefinition),
            // A session another agent delegated to, or one opened with no authority named, acts with its own: the one a
            // plugin contributes for it, or itself with no grants, so a consentable call can still be put to the person.
            defaultAuthority: (session) =>
              Effect.succeed(
                AssistantCapabilities.findSessionAuthority(
                  manager.getAll(AssistantCapabilities.SessionAuthority),
                  session,
                ) ?? {
                  principal: Principal.make(Obj.getURI(session)),
                  grants: [],
                },
              ),
            mcpEndpoint: (connection) =>
              ConnectorSpec.mcpEndpoint(manager.getAll(ConnectorSpec.Connector).flat(), connection),
          });
        }),
      ),
  });

const sessionAspectsSpec = (manager: CapabilityManager.CapabilityManager) =>
  Service.provide(SessionAspects.Service, {
    lifecycle: 'application',
    requires: [],
    make: () =>
      Layer.succeed(SessionAspects.Service, {
        inherit: (session, source) =>
          manager.getAll(AssistantCapabilities.SessionAspect).forEach((aspect) => aspect.inherit(session, source)),
      }),
  });

export default Capability.makeModule(
  Effect.fnUntraced(function* (options: AssistantOptions.AssistantPluginOptions | void) {
    const manager = yield* Capability.Service;
    const plugins = yield* Plugin.Service;
    return [
      Capability.contribute(Capabilities.ServiceProvider, makeAgentServiceSpec(plugins, options?.codeModeTurnProducer)),
      Capability.contribute(Capabilities.ServiceProvider, consentLayerSpec(manager)),
      Capability.contribute(Capabilities.ServiceProvider, sessionAspectsSpec(manager)),
    ];
  }),
);
