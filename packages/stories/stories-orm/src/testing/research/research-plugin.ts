//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { DXN } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';

import { type MountOpenAlexOptions, mountOpenAlex } from './openalex.ts';
import { ResearchSkill, makeResearchHandlers } from './research.ts';

/**
 * Mounts OpenAlex into the story's space, until the story unmounts, and offers the research skill over it. A plugin
 * rather than the harness's `onInit`, as a module has a scope that closes with the story.
 */
export const ResearchPlugin = Plugin.define<Omit<MountOpenAlexOptions, 'db'>>(
  Plugin.makeMeta({ key: DXN.make('com.example.plugin.research'), name: 'Research' }),
).pipe(
  Plugin.addModule((options) => ({
    id: 'com.example.plugin.research.module.mount',
    activatesOn: ClientEvents.SpacesAvailable,
    requires: [ClientCapabilities.Client],
    provides: [AppCapabilities.SkillDefinition, Capabilities.OperationHandler],
    activate: Effect.fnUntraced(function* () {
      const client = yield* ClientCapabilities.Client;
      // Forked, so the tools are registered before the chat is; a call made meanwhile waits for the mount.
      const opening = yield* StoryHarness.resolveSpace(client).pipe(
        Effect.flatMap(({ db }) => mountOpenAlex({ db, ...options })),
        Effect.forkScoped,
      );
      return [
        Capability.contribute(AppCapabilities.SkillDefinition, ResearchSkill),
        Capability.contribute(Capabilities.OperationHandler, makeResearchHandlers(Fiber.join(opening))),
      ];
    }),
  })),
  Plugin.make,
);
