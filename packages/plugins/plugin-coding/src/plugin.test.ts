//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as AppSpace from '@dxos/app-toolkit/AppSpace';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Project from '@dxos/compute/Project';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Feed, Filter, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import * as AssistantCapabilities from '@dxos/plugin-assistant/AssistantCapabilities';
import * as AssistantOperation from '@dxos/plugin-assistant/AssistantOperation';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { ContentBlock } from '@dxos/types';

import * as CodingPlugin from '#meta';

import * as Workspace from './Workspace.ts';

const composer = () => [
  ClientPlugin.make({}),
  SpacePlugin.make({}),
  TasksPlugin.make(),
  AssistantPlugin.make({
    aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(() => ({
      parts: [ScriptedLanguageModel.text('Done.')],
    })),
  }),
  // Provides what the assistant's agent service needs to be built.
  RoutinePlugin.make(),
  ProjectsPlugin.make(),
];

await Harness.preload({ plugins: [...composer(), CodingPlugin.make()] });

const DEVICE = 'this-device';

describe('CodingPlugin', () => {
  for (const [title, enabled] of [
    ['a fork and a delegated chat start in the folder of the chat they are made from', true],
    ['with the plugin off, chats fork and delegate without the folder, and stored folders stay', false],
  ] as const) {
    test(title, async ({ expect }) => {
      await using harness = await Harness.createComposerTestApp({
        plugins: enabled ? [...composer(), CodingPlugin.make()] : composer(),
      });
      const client = harness.get(ClientCapabilities.Client);
      await EffectEx.runAndForwardErrors(initializeIdentity(client));
      await harness.waitForEvent(ClientEvents.SpacesAvailable);
      const space = AppSpace.getDefaultSpace(client);
      invariant(space, 'Expected a default space.');

      const project = space.db.add(Project.make({ name: 'Code' }));
      Workspace.setHostPath(project, DEVICE, '/project');
      const chat = space.db.add(Agent.makeSession({ feed: Ref.make(space.db.add(Feed.make())) }));
      Workspace.setHostPath(chat, DEVICE, '/folder');
      await space.db.flush();

      const { object: fork } = await harness.runPromise(
        Operation.invoke(AssistantOperation.ForkChat, { chat, companionTo: project }, { spaceId: space.id }),
      );
      const expected = enabled ? '/folder' : undefined;
      expect(Workspace.hostPath(Workspace.get(fork), DEVICE)).toBe(expected);

      await harness.runPromise(
        Agent.delegate(chat, {
          target: { kind: 'session' },
          message: [ContentBlock.Text.make({ text: 'Say it.' })],
        }).pipe(Effect.provide(ServiceBroker.provide({ space: space.id }, Agent.Service))),
      );
      const others = (await space.db.query(Filter.type(Agent.Session)).run()).filter(
        ({ id }) => id !== chat.id && id !== fork.id,
      );
      expect(others.map((session) => Workspace.hostPath(Workspace.get(session), DEVICE))).toEqual([expected]);

      expect(Workspace.hostPath(Workspace.get(chat), DEVICE)).toBe('/folder');
      expect(Workspace.hostPath(Workspace.get(project), DEVICE)).toBe('/project');
      expect(harness.getAll(AssistantCapabilities.DefaultSkill)).toHaveLength(enabled ? 1 : 0);
    });
  }
});
