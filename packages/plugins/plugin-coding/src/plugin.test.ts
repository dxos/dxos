//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { describe, test } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as AppSpace from '@dxos/app-toolkit/AppSpace';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Project from '@dxos/compute/Project';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import { Annotation, Feed, Filter, Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import * as AssistantOperation from '@dxos/plugin-assistant/AssistantOperation';
import * as AssistantPlugin from '@dxos/plugin-assistant/AssistantPlugin';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as ProjectCapabilities from '@dxos/plugin-projects/ProjectCapabilities';
import * as ProjectsEvents from '@dxos/plugin-projects/ProjectsEvents';
import * as ProjectsPlugin from '@dxos/plugin-projects/ProjectsPlugin';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { toPublicKey } from '@dxos/protocols/buf';
import { ContentBlock } from '@dxos/types';

import * as CodingPlugin from '#meta';
import { CodingCapabilities } from '#types';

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
    ['with the plugin off, chats fork and delegate with the folder all the same', false],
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
      expect(Workspace.hostPath(Workspace.get(fork), DEVICE)).toBe('/folder');

      await harness.runPromise(
        Agent.delegate(chat, {
          target: { kind: 'session' },
          message: [ContentBlock.Text.make({ text: 'Say it.' })],
        }).pipe(Effect.provide(ServiceBroker.provide({ space: space.id }, Agent.Service))),
      );
      const others = (await space.db.query(Filter.type(Agent.Session)).run()).filter(
        ({ id }) => id !== chat.id && id !== fork.id,
      );
      expect(others.map((session) => Workspace.hostPath(Workspace.get(session), DEVICE))).toEqual(['/folder']);

      expect(Workspace.hostPath(Workspace.get(chat), DEVICE)).toBe('/folder');
      expect(Workspace.hostPath(Workspace.get(project), DEVICE)).toBe('/project');
    });
  }

  test("a fork filed outside the chat's project takes its folder, and one filed inside reads it there", async ({
    expect,
  }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: composer() });
    const client = harness.get(ClientCapabilities.Client);
    await EffectEx.runAndForwardErrors(initializeIdentity(client));
    await harness.waitForEvent(ClientEvents.SpacesAvailable);
    const space = AppSpace.getDefaultSpace(client);
    invariant(space, 'Expected a default space.');

    const project = space.db.add(Project.make({ name: 'Code' }));
    const elsewhere = space.db.add(Project.make({ name: 'Elsewhere' }));
    const makeChat = () => space.db.add(Agent.makeSession({ feed: Ref.make(space.db.add(Feed.make())) }));
    const [chat, companion] = [makeChat(), makeChat()];
    Obj.setParent(chat, project);
    Agent.linkCompanion({ session: companion, subject: chat });
    Workspace.setHostPath(project, DEVICE, '/project');
    // A folder that was chosen and cleared again is none.
    Workspace.setHostPath(chat, DEVICE, '/folder');
    Workspace.setHostPath(chat, DEVICE, undefined);
    await space.db.flush();

    const fork = async (companionTo: Project.Project) =>
      (
        await harness.runPromise(
          Operation.invoke(AssistantOperation.ForkChat, { chat, companionTo }, { spaceId: space.id }),
        )
      ).object;
    const [outside, inside] = [await fork(elsewhere), await fork(project)];
    expect(Workspace.hostPath(Workspace.get(outside), DEVICE)).toBe('/project');
    expect(Workspace.get(inside)).toEqual([]);
    expect(Agent.peekProject(inside)?.id).toBe(project.id);
    expect(Option.isNone(Annotation.get(outside, Agent.CompanionSessionAnnotation))).toBe(true);
  });

  test("a project's folder field stores this device's folder on the project, and drops the old one", async ({
    expect,
  }) => {
    await using harness = await Harness.createComposerTestApp({ plugins: [...composer(), CodingPlugin.make()] });
    const client = harness.get(ClientCapabilities.Client);
    await EffectEx.runAndForwardErrors(initializeIdentity(client));
    await harness.waitForEvent(ClientEvents.SpacesAvailable);
    await harness.fire(ProjectsEvents.Start);
    const space = AppSpace.getDefaultSpace(client);
    invariant(space, 'Expected a default space.');
    const device = toPublicKey(client.halo.device?.deviceKey)?.toHex();
    invariant(device, 'Expected a device key.');

    const registry = harness.get(Capabilities.AtomRegistry);
    const stateAtom = harness.get(CodingCapabilities.State);
    const project = space.db.add(Project.make({ name: 'Code' }));
    Workspace.setHostPath(project, DEVICE, '/elsewhere');
    registry.mount(stateAtom);
    registry.set(stateAtom, { repositories: { [project.id]: '/old', another: '/another' } });

    const field = harness
      .getAll(ProjectCapabilities.ConfigGroup)
      .flatMap(({ fields }) => fields)
      .find(({ key }) => key === 'folder');
    invariant(field, 'Expected the folder field.');
    const folder = field.value(project);
    registry.mount(folder);
    expect(registry.get(folder)).toBe('/old');

    registry.set(folder, ' /chosen ');
    expect(registry.get(folder)).toBe('/chosen');
    expect(Workspace.hostPath(Workspace.get(project), device)).toBe('/chosen');
    expect(registry.get(stateAtom).repositories).toEqual({ another: '/another' });

    registry.set(folder, undefined);
    expect(registry.get(folder)).toBeUndefined();
    expect(Workspace.hostPath(Workspace.get(project), DEVICE)).toBe('/elsewhere');
  });
});
