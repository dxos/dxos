//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React from 'react';

import { WorkerSandbox, WorkerSandboxBrowser, makeCodeModeTurnProducer } from '@dxos/agent-code-mode';
import { type MakeTurnProducer } from '@dxos/agent-runtime';
import * as ActivationEvents from '@dxos/app-framework/ActivationEvents';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as Role from '@dxos/app-framework/Role';
import * as Surface from '@dxos/app-framework/Surface';
import { DXN } from '@dxos/keys';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { ArtifactPanel, ScriptStack, ServicePanel } from './components/index.ts';
import { type InstrumentOptions, instrumentSandbox } from './instrument.ts';
import { type Recorder, useDiscoveryState } from './recorder.ts';

/** The panels of the demo, each a surface the story lays out beside the chat. */
export const DiscoveryRole = {
  Scripts: Role.make<Record<string, unknown>>('com.example.role.discovery.scripts'),
  Services: Role.make<Record<string, unknown>>('com.example.role.discovery.services'),
  Artifacts: Role.make<Record<string, unknown>>('com.example.role.discovery.artifacts'),
};

const ScriptsPanel = ({ recorder }: { recorder: Recorder }) => {
  const { scripts, calls, services } = useDiscoveryState(recorder);
  return <ScriptStack scripts={scripts} calls={calls} services={services} />;
};

const ServicesPanel = ({ recorder }: { recorder: Recorder }) => {
  const { services, registries, budgetUsd, spentUsd } = useDiscoveryState(recorder);
  return <ServicePanel services={services} registries={registries} budgetUsd={budgetUsd} spentUsd={spentUsd} />;
};

const ArtifactsPanel = ({ recorder }: { recorder: Recorder }) => {
  const { artifacts, services } = useDiscoveryState(recorder);
  return <ArtifactPanel artifacts={artifacts} services={services} />;
};

/**
 * Code mode on Composer's own worker sandbox, the path the app runs, with the sandbox instrumented so every program
 * and every service call it makes is recorded. The client is read per turn, since the sandbox connects to it.
 */
const codeModeTurnProducer =
  (manager: CapabilityManager.CapabilityManager, options: InstrumentOptions): MakeTurnProducer =>
  (turn) => {
    const [client] = manager.getAll(ClientCapabilities.Client);
    if (client === undefined) {
      return Effect.die(new Error('Code mode needs the client to connect its sandbox worker to.'));
    }
    const sandbox = WorkerSandbox.make({
      echo: () => WorkerSandbox.echoServices(client.services.rpc),
      spawn: WorkerSandboxBrowser.spawn(
        () => new Worker(new URL('../testing/code-mode-worker.ts', import.meta.url), { type: 'module' }),
      ),
    });
    return makeCodeModeTurnProducer({ sandbox: instrumentSandbox(sandbox, options) })(turn);
  };

/**
 * Runs every chat in code mode on an instrumented sandbox, and contributes the demo's panels, which read what the
 * sandbox records.
 */
export const ServiceDiscoveryPlugin = Plugin.define<InstrumentOptions>(
  Plugin.makeMeta({ key: DXN.make('com.example.plugin.serviceDiscovery'), name: 'Service discovery' }),
).pipe(
  Plugin.addModule((options) => ({
    id: 'com.example.plugin.serviceDiscovery.module.codeMode',
    // Startup: the agent service reads the engine when a process spawns, which the first prompt does.
    activatesOn: ActivationEvents.Startup,
    provides: [AssistantCapabilities.AgentTurnProducer, Capabilities.ReactSurface],
    activate: Effect.fnUntraced(function* () {
      const manager = yield* Capability.Service;
      const { recorder } = options;
      return [
        Capability.contribute(AssistantCapabilities.AgentTurnProducer, codeModeTurnProducer(manager, options)),
        Capability.contribute(Capabilities.ReactSurface, [
          Surface.create({
            id: 'discovery.scripts',
            filter: Surface.makeFilter(DiscoveryRole.Scripts),
            component: () => <ScriptsPanel recorder={recorder} />,
          }),
          Surface.create({
            id: 'discovery.services',
            filter: Surface.makeFilter(DiscoveryRole.Services),
            component: () => <ServicesPanel recorder={recorder} />,
          }),
          Surface.create({
            id: 'discovery.artifacts',
            filter: Surface.makeFilter(DiscoveryRole.Artifacts),
            component: () => <ArtifactsPanel recorder={recorder} />,
          }),
        ]),
      ];
    }),
  })),
  Plugin.make,
);
