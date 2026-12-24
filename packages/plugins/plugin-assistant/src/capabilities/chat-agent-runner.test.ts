//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import { describe, test } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Reducer from '@dxos/compute/Reducer';
import { Database, Feed, Filter, Obj, Query } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { EntityId } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Channel, Message, Task, Thread } from '@dxos/types';

import * as AssistantPlugin from '#meta';

const types = [Channel.Channel, Feed.Feed, Message.Message, Task.Task];

await Harness.preload({ plugins: [ClientPlugin.make({ types }), AssistantPlugin.make(), RoutinePlugin.make()] });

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

  test('stops the turn when the caller gives up on it', { timeout: 120_000 }, async ({ expect }) => {
    let requests = 0;
    await using harness = await Harness.createComposerTestApp({
      plugins: [
        ClientPlugin.make({ types }),
        AssistantPlugin.make({
          aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(() => {
            requests++;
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
    const outcome = await harness.runPromise(run.pipe(Effect.timeoutOption(2_000), Effect.map(Option.isNone)));
    expect(outcome).toBe(true);
    expect(requests).toBe(1);

    await new Promise((resolve) => setTimeout(resolve, 4_000));
    const written = await EffectEx.runPromise(TrajectoryStore.messages(feed).pipe(Effect.provide(Database.layer(db))));
    expect(written.map(Message.extractText)).not.toContain('Too late.');
  });
});
