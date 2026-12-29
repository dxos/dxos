//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as CapabilityManager from '@dxos/app-framework/CapabilityManager';
import { Alarm, SessionStore, TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { Message } from '@dxos/types';

import { AssistantOperationHandlerSet } from '#operations';
import { AssistantOperation } from '#types';

EntityId.dangerouslyDisableRandomness();

/** An assistant whose model says `replies`, one a turn. */
const TestLayer = (...replies: string[]) =>
  layerFor(
    ScriptedLanguageModel.scriptedAiService(
      replies.map((reply) => ({ parts: reply ? [ScriptedLanguageModel.text(reply)] : [] })),
    ),
  );

const layerFor = (aiService: ReturnType<typeof ScriptedLanguageModel.scriptedAiService>) =>
  AssistantTestLayer({
    operationHandlers: AssistantOperationHandlerSet,
    types: [Agent.Session, Alarm.Alarm, Feed.Feed, Message.Message],
    aiService,
    extraServices: Layer.sync(Capability.Service, () => {
      const registry = AtomRegistry.make();
      const manager = CapabilityManager.make({ registry });
      manager.contribute({ module: 'test', interface: Capabilities.AtomRegistry, implementation: registry });
      return manager;
    }),
  });

const makeChat = Effect.gen(function* () {
  const feed = yield* Database.add(TrajectoryStore.makeFeed());
  const chat = yield* Database.add(Agent.makeSession({ feed: Ref.make(feed) }));
  yield* Database.flush();
  return chat;
});

describe('SendToSession', () => {
  it.effect(
    'returns the answer to each prompt, and none for a turn that says nothing',
    Effect.fnUntraced(
      function* ({ expect }) {
        const chat = yield* makeChat;
        const session = chat.id;
        const send = (prompt: string, event?: boolean) =>
          Operation.invoke(AssistantOperation.SendToSession, { session, prompt, event });
        expect(yield* send('first')).toEqual({ answer: 'One.' });
        expect(yield* send('second', true)).toEqual({ answer: 'Two.' });
        // Not the answer to an earlier prompt.
        expect((yield* send('third')).answer).toBeUndefined();

        const history = yield* TrajectoryStore.history(yield* Database.load(chat.feed));
        const dispositions = history
          .filter(({ sender }) => sender.role === 'user')
          .flatMap(({ blocks }) => blocks.flatMap((block) => (block._tag === 'text' ? [block] : [])))
          .map(({ text, disposition }) => [text, disposition]);
        expect(dispositions).toEqual([
          ['first', undefined],
          ['second', 'synthetic'],
          ['third', undefined],
        ]);
      },
      Effect.provide(TestLayer('One.', 'Two.', '')),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'gives each of two callers the answer to its own prompt',
    Effect.fnUntraced(
      function* ({ expect }) {
        const chat = yield* makeChat;
        const answers = yield* Effect.forEach(
          ['first', 'second'],
          (prompt) =>
            Operation.invoke(AssistantOperation.SendToSession, {
              session: chat.id,
              prompt,
              event: prompt === 'second',
            }),
          { concurrency: 'unbounded' },
        );
        // Whichever prompt ran first got the first reply, so the conversation says which answer is whose.
        const history = yield* TrajectoryStore.history(yield* Database.load(chat.feed));
        const texts = history.map((message) => Message.extractText(message)).filter(Boolean);
        const replyTo = (prompt: string) => texts[texts.indexOf(prompt) + 1];
        expect(answers.map(({ answer }) => answer)).toEqual([replyTo('first'), replyTo('second')]);
        expect(new Set(answers.map(({ answer }) => answer))).toEqual(new Set(['One.', 'Two.']));
      },
      Effect.provide(TestLayer('One.', 'Two.')),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'answers while the agent has an alarm set for later',
    Effect.fnUntraced(
      function* ({ expect }) {
        const chat = yield* makeChat;
        const feed = yield* Database.load(chat.feed);
        const store = new SessionStore();
        const alarm = yield* store.setAlarm(feed, { wakeAt: Date.now() + 60 * 60_000, message: 'much later' });
        const send = (prompt: string) =>
          Operation.invoke(AssistantOperation.SendToSession, { session: chat.id, prompt }).pipe(
            Effect.timeoutOption('4 seconds'),
            Effect.map(Option.getOrElse(() => 'still waiting')),
          );
        expect(yield* send('first')).toEqual({ answer: 'One.' });
        expect(yield* send('second')).toEqual({ answer: 'Two.' });
        expect((yield* store.loadPending(feed)).pendingAlarms.map(({ id }) => id)).toEqual([alarm.id]);
      },
      Effect.provide(TestLayer('One.', 'Two.')),
      TestHelpers.provideTestContext,
    ),
  );

  it.live(
    'fails when the turn fails while an alarm is set for later',
    Effect.fnUntraced(
      function* ({ expect }) {
        const chat = yield* makeChat;
        const feed = yield* Database.load(chat.feed);
        yield* new SessionStore().setAlarm(feed, { wakeAt: Date.now() + 60 * 60_000, message: 'much later' });
        const exit = yield* Operation.invoke(AssistantOperation.SendToSession, {
          session: chat.id,
          prompt: 'first',
        }).pipe(Effect.exit, Effect.timeoutOption('4 seconds'));
        expect(Option.map(exit, Exit.isFailure)).toEqual(Option.some(true));
      },
      Effect.provide(
        layerFor(
          ScriptedLanguageModel.scriptedAiService(() => ({
            fail: new AiError.AiError({
              module: 'test',
              method: 'generateText',
              reason: new AiError.UnknownError({ description: 'The model is down.' }),
            }),
          })),
        ),
      ),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'fails for an id that names no chat',
    Effect.fnUntraced(
      function* ({ expect }) {
        const chat = yield* makeChat;
        for (const session of [EntityId.random(), Obj.ID.make(chat.feed.target?.id ?? '')]) {
          const result = yield* Effect.exit(
            Operation.invoke(AssistantOperation.SendToSession, { session, prompt: 'hello' }),
          );
          expect(String(result)).toContain('No such chat');
        }
      },
      Effect.provide(TestLayer()),
      TestHelpers.provideTestContext,
    ),
  );
});
