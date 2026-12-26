//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import { AiContext, TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { toCursorRange } from '@dxos/echo-client';
import { Doc } from '@dxos/echo-doc';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { EntityId } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as OutlineOperation from '@dxos/plugin-tasks/OutlineOperation';
import * as OutlineSkill from '@dxos/plugin-tasks/OutlineSkill';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Message, Outline } from '@dxos/types';

import * as AssistantPlugin from '#meta';
import { AssistantOperation } from '#types';

const types = [Feed.Feed, Message.Message, Outline.Outline, Skill.Skill];

await Harness.preload({
  plugins: [
    ClientPlugin.make({ types }),
    SpacePlugin.make({}),
    TasksPlugin.make(),
    AssistantPlugin.make(),
    RoutinePlugin.make(),
  ],
});

EntityId.dangerouslyDisableRandomness();

describe('AgentService', () => {
  test('gives an unsaved chat its context and saves it before it runs', { timeout: 120_000 }, async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [
        ClientPlugin.make({ types }),
        SpacePlugin.make({}),
        TasksPlugin.make(),
        AssistantPlugin.make({
          aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(() => ({
            parts: [ScriptedLanguageModel.text('Done.')],
          })),
        }),
        RoutinePlugin.make(),
      ],
    });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(
      initializeIdentity(harness.get(ClientCapabilities.Client)),
    );
    const { db } = defaultSpace;
    const spaceId = defaultSpace.id;
    const { invokePromise } = harness.get(Capabilities.OperationInvoker);
    const subject = db.add(Outline.make({ name: 'Launch plan', content: '- find pricing' }));
    const { data } = await invokePromise(AssistantOperation.CreateChat, {}, { spaceId });
    const chat = data?.object;
    invariant(chat);
    expect(Obj.getDatabase(chat)).toBeUndefined();

    // Before any event has started the assistant.
    expect(
      (await invokePromise(AssistantOperation.BindChatContext, { chat, subject }, { spaceId })).error,
    ).toBeUndefined();
    const { skills } = await EffectEx.runPromise(
      AiContext.readBindings(await chat.feed.load()).pipe(Effect.provide(Database.layer(db))),
    );
    expect([...skills].map(({ uri }) => uri.toString())).toContain(Skill.registryURI(OutlineSkill.key).toString());

    const { error } = await invokePromise(
      AssistantOperation.RunPromptInChat,
      { chat, companionTo: subject, prompt: 'Hello.', wait: true },
      { spaceId },
    );
    expect(error).toBeUndefined();
    const sessions = await db.query(Filter.type(Agent.Session)).run();
    expect(sessions.map(({ id }) => id)).toEqual([chat.id]);
    expect(Obj.getParent(chat)?.id).toBe(subject.id);

    // A thread belongs to one chat, so it says nothing about one still to be found.
    const refused = await invokePromise(
      AssistantOperation.RunPromptInChat,
      { companionTo: subject, prompt: 'Hello.', thread: Agent.Thread.make('thread') },
      { spaceId },
    );
    expect(refused.error).toBeDefined();
  });

  test(
    "sends an assigned outline item to the outline's session, starting one and then reusing it",
    { timeout: 120_000 },
    async ({ expect }) => {
      const requests: { text: string; tools: readonly string[] }[] = [];
      await using harness = await Harness.createComposerTestApp({
        plugins: [
          ClientPlugin.make({ types }),
          SpacePlugin.make({}),
          TasksPlugin.make(),
          AssistantPlugin.make({
            aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(({ text, tools }) => {
              requests.push({ text, tools });
              return { parts: [ScriptedLanguageModel.text('Done.')] };
            }),
          }),
          RoutinePlugin.make(),
        ],
      });
      const { defaultSpace } = await EffectEx.runAndForwardErrors(
        initializeIdentity(harness.get(ClientCapabilities.Client)),
      );
      const { db } = defaultSpace;
      const subject = db.add(Outline.make({ name: 'Launch plan', content: '- find pricing\n- book the venue' }));
      const text = await subject.content.load();
      const assign = async (request: string) => {
        const from = text.content.indexOf(request);
        const item = toCursorRange(Doc.createAccessor(text, ['content']), from, from + request.length);
        const { error } = await harness
          .get(Capabilities.OperationInvoker)
          .invokePromise(
            OutlineOperation.AssignItem,
            { outline: Ref.make(subject), item },
            { spaceId: defaultSpace.id },
          );
        expect(error).toBeUndefined();
      };

      await assign('find pricing');
      await assign('book the venue');

      const sessions = await db.query(Filter.type(Agent.Session)).run();
      expect(sessions.map((session) => Obj.getParent(session)?.id)).toEqual([subject.id]);

      // The outline's own tools reach the model, and so does the context, which the chat does not show.
      const asked = requests.find(({ text }) => text.includes('<request>find pricing</request>'));
      expect(asked?.tools).toContain(Skill.toolName(OutlineOperation.UpdateOutlineItem));
      const feed = await sessions[0].feed.load();
      const history = await EffectEx.runPromise(TrajectoryStore.history(feed).pipe(Effect.provide(Database.layer(db))));
      const visible = history.flatMap(({ blocks }) =>
        blocks.flatMap((block) => (block._tag === 'text' && block.disposition !== 'synthetic' ? [block.text] : [])),
      );
      expect(visible).toEqual(['find pricing', 'Done.', 'book the venue', 'Done.']);
    },
  );
});
