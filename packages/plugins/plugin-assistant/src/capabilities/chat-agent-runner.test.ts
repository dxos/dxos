//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { AiContext, TrajectoryStore } from '@dxos/assistant';
import { Trigger } from '@dxos/async';
import * as Agent from '@dxos/compute/Agent';
import * as Reducer from '@dxos/compute/Reducer';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { EntityId } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Channel, Message, Task, Thread } from '@dxos/types';

import * as AssistantPlugin from '#meta';
import { AssistantCapabilities } from '#types';

const types = [Channel.Channel, Feed.Feed, Message.Message, Task.Task];

await Harness.preload({
  plugins: [ClientPlugin.make({ types }), SpacePlugin.make({}), AssistantPlugin.make(), RoutinePlugin.make()],
});

EntityId.dangerouslyDisableRandomness();

describe('ChatAgentRunner', () => {
  test(
    'works in a thread of its own per message, which the chat does not show',
    { timeout: 120_000 },
    async ({ expect }) => {
      const requests: string[] = [];
      await using harness = await Harness.createComposerTestApp({
        plugins: [
          ClientPlugin.make({ types }),
          AssistantPlugin.make({
            aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(({ text }) => {
              requests.push(text);
              return { parts: [ScriptedLanguageModel.text(requests.length === 1 ? 'Due Friday.' : 'Ben owns it.')] };
            }),
          }),
          RoutinePlugin.make(),
        ],
      });
      const { defaultSpace } = await EffectEx.runAndForwardErrors(
        initializeIdentity(harness.get(ClientCapabilities.Client)),
      );
      const { db } = defaultSpace;

      const task = db.add(Task.make({ title: 'Requirements' }));
      const chat = db.add(Channel.make({ name: 'engineering' }));
      await chat.backend.config.load();
      const feed = Channel.getFeed(chat);
      invariant(feed);
      const runner = harness.get(AppCapabilities.ChatAgentRunner);
      const ask = async (text: string, objects: Obj.Unknown[] = []) => {
        const message = Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text }] });
        await db.appendToFeed(feed, [message]);
        return harness.runPromise(runner.run({ chat, feed, message, messages: [{ author: 'Alice', text }], objects }));
      };

      await db.appendToFeed(feed, [
        Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: 'Said long ago.' }] }),
      ]);
      expect(await ask('@Kai when is this due?', [task])).toBe('Due Friday.');
      expect(await ask('@Kai who owns it?')).toBe('Ben owns it.');

      // The model gets what the caller chose of the chat, not what else its feed holds.
      expect(requests).toHaveLength(2);
      expect(requests[0]).toContain('Alice: @Kai when is this due?');
      expect(requests[0]).toContain('engineering');
      expect(requests[0]).not.toContain('Said long ago.');
      expect(requests[1]).not.toContain('when is this due?');
      expect(requests[1]).not.toContain('Due Friday.');

      const messages = Thread.sortMessages(await db.query(Thread.messagesQuery(feed)).run());
      expect(messages.map(Message.extractText)).toEqual([
        'Said long ago.',
        '@Kai when is this due?',
        '@Kai who owns it?',
      ]);

      const { state } = await EffectEx.runPromise(
        TrajectoryStore.load(feed, Reducer.thread).pipe(Effect.provide(Database.layer(db))),
      );
      expect(state.lanes.filter(({ kind }) => kind === 'fork')).toHaveLength(2);
      const history = await EffectEx.runPromise(TrajectoryStore.history(feed).pipe(Effect.provide(Database.layer(db))));
      expect(history.map(Message.extractText)).not.toContain('Due Friday.');

      // One session serves the chat, out of reach of the channel's own assistant panel.
      const sessions = await db.query(Filter.type(Agent.Session)).run();
      expect(sessions.map((session) => Obj.getParent(session)?.id)).toEqual([feed.id]);
      const children = await db.query(Query.select(Filter.id(chat.id)).children()).run();
      expect(children.some(Obj.instanceOf(Agent.Session))).toBe(false);
    },
  );

  test('leaves the shared session with the bindings it had', { timeout: 120_000 }, async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [
        ClientPlugin.make({ types: [...types, Skill.Skill] }),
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
    const chat = db.add(Channel.make({ name: 'engineering' }));
    await chat.backend.config.load();
    const feed = Channel.getFeed(chat);
    invariant(feed);
    const runner = harness.get(AppCapabilities.ChatAgentRunner);
    const ask = async (objects: Obj.Unknown[]) => {
      const message = Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: '@Kai hi' }] });
      await db.appendToFeed(feed, [message]);
      await harness.runPromise(runner.run({ chat, feed, message, messages: [{ text: '@Kai hi' }], objects }));
    };
    const provideDatabase = Effect.provide(Database.layer(db));
    const bound = async () => (await EffectEx.runPromise(AiContext.readBindings(feed).pipe(provideDatabase))).toJSON();

    await ask([]);
    const kept = db.add(Task.make({ title: 'Kept' }));
    await EffectEx.runPromise(
      Effect.gen(function* () {
        const runtime = yield* Effect.context<Database.Service>();
        const binder = new AiContext.Binder({ feed, runtime });
        yield* Effect.promise(() => binder.use((binder) => binder.bind({ objects: [Ref.make(kept)] })));
      }).pipe(provideDatabase),
    );
    const before = await bound();
    expect(before.objects).toHaveLength(2);

    const skill = db.add(Skill.make({ key: 'com.example.skill.review', name: 'Review' }));
    await ask([kept, skill, db.add(Task.make({ title: 'Linked' }))]);
    expect(await bound()).toEqual(before);
  });

  test('edits an object but does not delete one', { timeout: 120_000 }, async ({ expect }) => {
    const requests: string[] = [];
    const calls: ScriptedLanguageModel.ScriptedPart[] = [];
    await using harness = await Harness.createComposerTestApp({
      plugins: [
        ClientPlugin.make({ types }),
        SpacePlugin.make({}),
        AssistantPlugin.make({
          aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(({ prompt }) => {
            requests.push(JSON.stringify(prompt));
            return { parts: [calls[requests.length - 1] ?? ScriptedLanguageModel.text('Done.')] };
          }),
          codeModeTurnProducer: () => () => Effect.die(new Error('Code mode holds the database.')),
        }),
        RoutinePlugin.make(),
      ],
    });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(
      initializeIdentity(harness.get(ClientCapabilities.Client)),
    );
    const { db } = defaultSpace;
    harness
      .get(Capabilities.AtomRegistry)
      .update(harness.get(AssistantCapabilities.Settings), (settings) => ({ ...settings, codeMode: true }));
    const task = db.add(Task.make({ title: 'Draft' }));
    const chat = db.add(Channel.make({ name: 'engineering' }));
    await chat.backend.config.load();
    const feed = Channel.getFeed(chat);
    invariant(feed);
    const uri = Obj.getURI(task);
    calls.push(
      ScriptedLanguageModel.toolCall(Skill.toolName(SpaceOperation.UpdateObject), {
        object: uri,
        properties: { title: 'Final' },
      }),
      ScriptedLanguageModel.toolCall(Skill.toolName(SpaceOperation.RemoveObjects), { refs: [uri] }),
    );

    const message = Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: '@Kai delete it' }] });
    await db.appendToFeed(feed, [message]);
    const runner = harness.get(AppCapabilities.ChatAgentRunner);
    const steps: string[] = [];
    const run = runner.run({
      chat,
      feed,
      message,
      messages: [{ text: '@Kai delete it' }],
      objects: [task],
      onStatus: (status) => steps.push(status),
    });
    expect(await harness.runPromise(run)).toBe('Done.');
    expect(steps.filter((step, index) => step !== steps[index - 1])).toEqual([
      'Updating object…',
      'Removing objects…',
      'Writing a reply…',
    ]);

    expect(requests).toHaveLength(3);
    expect(requests[0]).toContain('Link every object you created');
    expect(requests[2]).toContain('is destructive, which is not allowed here');
    const tasks = await db.query(Filter.type(Task.Task)).run();
    expect(tasks.map(({ title }) => title)).toEqual(['Final']);

    // The session's trace still holds the first turn.
    const next: string[] = [];
    await harness.runPromise(
      runner.run({
        chat,
        feed,
        message,
        messages: [{ text: '@Kai thanks' }],
        objects: [],
        onStatus: (status) => next.push(status),
      }),
    );
    expect(new Set(next)).toEqual(new Set(['Writing a reply…']));
  });

  test('stops the turn when the caller gives up on it', { timeout: 120_000 }, async ({ expect }) => {
    const asked = new Trigger();
    await using harness = await Harness.createComposerTestApp({
      plugins: [
        ClientPlugin.make({ types }),
        AssistantPlugin.make({
          aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(() => {
            asked.wake();
            return { parts: [ScriptedLanguageModel.text('Too late.')], delay: 3_000 };
          }),
        }),
        RoutinePlugin.make(),
      ],
    });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(
      initializeIdentity(harness.get(ClientCapabilities.Client)),
    );
    const { db } = defaultSpace;
    const chat = db.add(Channel.make({ name: 'engineering' }));
    await chat.backend.config.load();
    const feed = Channel.getFeed(chat);
    invariant(feed);
    const message = Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: '@Kai hi' }] });
    await db.appendToFeed(feed, [message]);

    const runner = harness.get(AppCapabilities.ChatAgentRunner);
    const run = runner.run({ chat, feed, message, messages: [{ text: '@Kai hi' }], objects: [] });
    // Gives up while the model answers, however long the turn took to start.
    const outcome = await harness.runPromise(
      run.pipe(Effect.as('answered'), Effect.raceFirst(Effect.promise(() => asked.wait()).pipe(Effect.as('gave up')))),
    );
    expect(outcome).toBe('gave up');

    await new Promise((resolve) => setTimeout(resolve, 4_000));
    const written = await EffectEx.runPromise(TrajectoryStore.messages(feed).pipe(Effect.provide(Database.layer(db))));
    expect(written.map(Message.extractText)).not.toContain('Too late.');
  });
});
