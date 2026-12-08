//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import React, { useEffect } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import * as ApifyPlugin from '@dxos/plugin-apify/ApifyPlugin';
import * as ApisGuruPlugin from '@dxos/plugin-apis-guru/ApisGuruPlugin';
import * as CloudflareAiPlugin from '@dxos/plugin-cloudflare-ai/CloudflareAiPlugin';
import * as CloudflarePlugin from '@dxos/plugin-cloudflare/CloudflarePlugin';
import * as ModelContextProtocolPlugin from '@dxos/plugin-modelcontextprotocol/ModelContextProtocolPlugin';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as StudioPlugin from '@dxos/plugin-studio/StudioPlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import * as Layout from '@dxos/react-ui/Layout';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';

import {
  BUDGET_USD,
  COMPOSER_REGISTRY,
  DiscoveryRole,
  PROMPT,
  Recorder,
  RegistryBar,
  ServiceDiscoveryPlugin,
  useDiscoveryState,
  victoriaArtifacts,
  victoriaModel,
} from '../../discovery/index.ts';
import { StoryRole } from '../../modules/index.ts';
import { createDecorators, storyParameters } from '../../testing/index.ts';

type StoryArgs = { recorder: Recorder };

/**
 * Sizes the registries live as the story opens: each contributed registry by what it states (none for one that states
 * no size), and the Composer Plugin Registry by what the app's broker lists.
 */
const useRegistrySizes = (recorder: Recorder) => {
  const registries = Hooks.useCapabilities(Capabilities.ServiceRegistry);
  const brokers = Hooks.useCapabilities(Capabilities.ServiceBroker);

  useEffect(() => {
    recorder.emit({ type: 'session-started', budgetUsd: BUDGET_USD });
  }, [recorder]);

  useEffect(() => {
    const sized = (id: string, name: string, site: string, count?: number) =>
      Effect.sync(() =>
        recorder.emit({
          type: 'registry-sized',
          registry: { id, name, site, ...(count !== undefined ? { count } : {}) },
        }),
      );
    const fiber = Effect.runFork(
      Effect.all(
        [
          ...registries.map((registry) =>
            ServiceRegistry.sizeOf(registry).pipe(
              Effect.match({ onFailure: () => undefined, onSuccess: (size) => size?.count }),
              Effect.flatMap((count) => sized(registry.id, registry.name, registry.id, count)),
            ),
          ),
          ...brokers
            .slice(0, 1)
            .map((broker) =>
              broker.services.get.pipe(
                Effect.flatMap((services) =>
                  sized(COMPOSER_REGISTRY, 'Composer Plugin Registry', 'enabled plugins', services.length),
                ),
              ),
            ),
        ],
        { concurrency: 'unbounded', discard: true },
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  }, [recorder, registries, brokers]);
};

/** The registries along the top; the chat, the scripts over the services they called, and the artifacts below. */
const DiscoveryStory = ({ recorder }: StoryArgs) => {
  useRegistrySizes(recorder);
  const { registries, services } = useDiscoveryState(recorder);
  return (
    <Layout.Grid rows={['min', 'fill']} classNames='dx-fill bg-base-surface' data-testid='service-discovery'>
      <div className='p-2 border-b border-separator'>
        <RegistryBar registries={registries} services={services} />
      </div>
      {/* The container covers its parent, so it needs a positioned row of its own to stay below the bar. */}
      <div className='relative min-h-0'>
        <ModuleContainer.Root
          layout={[
            [{ type: StoryRole.Chat, data: { initialPrompt: PROMPT } }],
            [DiscoveryRole.Scripts, DiscoveryRole.Services],
            [DiscoveryRole.Artifacts],
          ]}
          columns='26rem_1fr_24rem'
          rows={[undefined, '3fr_2fr']}
          tiling='flush'
        />
      </div>
    </Layout.Grid>
  );
};

/** The plugins whose registries and services the agent reaches, and the instrumented code-mode engine. */
const plugins = (recorder: Recorder) => [
  ApisGuruPlugin.make(),
  ModelContextProtocolPlugin.make(),
  ApifyPlugin.make(),
  // Cloudflare AI's video generators need Studio, which needs Projects and Tasks, and the Cloudflare account plugin.
  TasksPlugin.make(),
  ProjectsPlugin.make(),
  StudioPlugin.make(),
  CloudflarePlugin.make(),
  CloudflareAiPlugin.make(),
  ServiceDiscoveryPlugin({ recorder, artifacts: victoriaArtifacts }),
];

// Seeded only when the dev server was started with them, since every run and generation is billed to their accounts.
const accessTokens = StoryHarness.accessTokensFromEnv({
  'cloudflare.com': import.meta.env.VITE_CLOUDFLARE_API_TOKEN,
  'apify.com': import.meta.env.VITE_APIFY_TOKEN,
});

const meta: Meta<StoryArgs> = {
  title: 'stories/stories-assistant/services/ServiceDiscovery',
  render: DiscoveryStory,
  parameters: { ...storyParameters, controls: { disable: true } },
};

export default meta;

type Story = StoryObj<typeof meta>;

const scripted = new Recorder();

/**
 * Composer's assistant plans a weekend in Victoria, BC on a scripted model: only the model's words and programs are
 * scripted, and each program reads what the last one printed. Every program runs through the real `eval` tool, the
 * app's broker, the registry plugins and the services they reach.
 */
export const Scripted: Story = {
  args: { recorder: scripted },
  decorators: createDecorators({ scripted: victoriaModel, plugins: plugins(scripted), accessTokens }),
};

const live = new Recorder();

/** The same session on a real model, through the AI service the story's config names. */
export const Live: Story = {
  args: { recorder: live },
  decorators: createDecorators({ plugins: plugins(live), accessTokens }),
  tags: ['manual'],
};
