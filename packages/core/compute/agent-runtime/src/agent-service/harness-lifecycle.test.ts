//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, ChatLock, Harness, makeAiSessionTurnProducer, SessionStore, TrajectoryStore } from '@dxos/assistant';
import { storageServiceLayer } from '@dxos/compute-runtime';
import * as Reducer from '@dxos/compute/Reducer';
import * as StorageService from '@dxos/compute/StorageService';
import { type Feed } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { Message } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';

const { text, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

/** A host with no children: these conversations call no tools. */
const host: Harness.Host = {
  spawnChild: () => Effect.die(new Error('no child expected')),
  awaitChild: () => Effect.fail(new Harness.ChildGoneError()),
  stopChild: () => Effect.void,
};

const prompt = (content: string) => ({
  message: Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: content }] }),
});

/** A harness on a fresh conversation, stepped by the test in place of a process. */
const makeHarnessWith = Effect.fnUntraced(function* (options: Pick<Harness.HarnessOptions, 'makeTurnProducer'>) {
  const session = yield* AgentService.createSession();
  // The cells a process would be given, here for the one harness of the test.
  const storage = storageServiceLayer(yield* KeyValueStore.KeyValueStore, 'harness/');
  const services = yield* Effect.context<Exclude<Harness.Services, StorageService.StorageService>>();
  const provide = <A, E>(effect: Effect.Effect<A, E, Harness.Services>) =>
    effect.pipe(Effect.provideService(StorageService.StorageService, storage), Effect.provide(services), Effect.orDie);
  const harness = yield* provide(Harness.make({ chat: session.chat, feed: session.feed, host, ...options }));
  return {
    feed: session.feed,
    submit: (input: Harness.Input) => provide(harness.submit(input)),
    run: (limits?: Harness.RunLimits) => provide(harness.run(limits)),
    stop: provide(harness.stop),
    close: provide(harness.close),
    exitOf: <A>(effect: Effect.Effect<A, Harness.HarnessClosedError, Harness.Services>) =>
      effect.pipe(Effect.provideService(StorageService.StorageService, storage), Effect.provide(services), Effect.exit),
    harness,
  };
});
const makeHarness = makeHarnessWith({});

/** The model's replies in the order it gave them; a turn's closing message has no text and is left out. */
const replies = (feed: Parameters<typeof TrajectoryStore.history>[0]) =>
  Effect.map(TrajectoryStore.history(feed), (messages) =>
    messages
      .filter((message) => message.sender.role === 'assistant')
      .map((message) => Message.extractText(message))
      .filter((reply) => reply.length > 0),
  );

const layer = () =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    aiService: scriptedAiService(Array.from({ length: 8 }, (_, index) => ({ parts: [text(`Reply ${index + 1}.`)] }))),
  });

/** Has the chat as another process does, until the effect it returns is run. */
const holdChat = Effect.fnUntraced(function* (feed: Feed.Feed) {
  const held = yield* Deferred.make<void>();
  const release = yield* Deferred.make<void>();
  const holder = yield* ChatLock.exclusive(
    ChatLock.idOf(feed),
    () => Effect.andThen(Deferred.succeed(held, undefined), Deferred.await(release)),
    Effect.void,
  ).pipe(Effect.forkChild);
  yield* Deferred.await(held);
  return Effect.andThen(Deferred.succeed(release, undefined), Fiber.join(holder));
});

describe('Harness lifecycle', () => {
  it.effect(
    'submit runs no turn, and run takes entries until none is due',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness;
        const { feed } = agent;
        const queued = yield* agent.submit(prompt('first'));
        expect(queued.at).toBeDefined();
        expect(queued.settled).toBe(false);
        yield* agent.submit(prompt('second'));
        expect(yield* replies(feed)).toEqual([]);

        const wake = yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.', 'Reply 2.']);
        expect(wake).toEqual({ settled: true });
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a step limit ends run between entries and answers when to call again',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness;
        const { feed } = agent;
        yield* agent.submit(prompt('first'));
        yield* agent.submit(prompt('second'));

        const limited = yield* agent.run({ steps: 1 });
        expect(yield* replies(feed)).toEqual(['Reply 1.']);
        expect(limited.at).toBeDefined();
        expect(limited.settled).toBe(false);

        const wake = yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.', 'Reply 2.']);
        expect(wake).toEqual({ settled: true });
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a run leaves what it finds on the feed to the process that has the chat',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness;
        const { feed } = agent;
        yield* new SessionStore().enqueueMessage(feed, prompt('first').message);
        const release = yield* holdChat(feed);
        // Would not return while the chat is held, had it waited for it.
        yield* agent.run();
        expect(yield* replies(feed)).toEqual([]);

        yield* release;
        yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a time limit that passes while another process has the chat takes no entry',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness;
        const { feed } = agent;
        yield* agent.submit(prompt('first'));
        const release = yield* holdChat(feed);
        const run = yield* agent.run({ time: Duration.zero }).pipe(Effect.forkChild({ startImmediately: true }));
        yield* release;
        const late = yield* Fiber.join(run);
        expect(yield* replies(feed)).toEqual([]);
        expect(late.at).toBeDefined();

        yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a prompt withdrawn after it was read off the queue is not answered',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarnessWith({
          makeTurnProducer: (context) =>
            Effect.map(makeAiSessionTurnProducer(context), (producer) => ({
              ...producer,
              // A person withdraws the prompt just before the turn takes it up.
              runTurn: (request) =>
                Effect.andThen(
                  request.source && 'message' in request.source
                    ? TrajectoryStore.cancelPrompt(context.feed, request.source.message).pipe(
                        Effect.provide(context.runtime),
                      )
                    : Effect.void,
                  producer.runTurn(request),
                ),
            })),
        });
        const { feed } = agent;
        yield* agent.submit(prompt('first'));
        yield* agent.run();
        expect(yield* replies(feed)).toEqual([]);
        expect((yield* TrajectoryStore.load(feed, Reducer.session)).state.turns).toEqual([]);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'stop withdraws what no turn has taken, and the harness takes the next prompt',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness;
        const { feed } = agent;
        yield* agent.submit(prompt('first'));
        yield* agent.submit(prompt('second'));

        const withdrawn = yield* agent.stop;
        expect(withdrawn).toHaveLength(2);
        expect((yield* new SessionStore().loadPending(feed)).pendingMessages).toEqual([]);
        yield* agent.run();
        expect(yield* replies(feed)).toEqual([]);

        yield* agent.submit(prompt('third'));
        yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.']);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'every call after close fails',
    Effect.fnUntraced(
      function* (_) {
        const agent = yield* makeHarness;
        yield* agent.close;
        const exit = yield* agent.exitOf(agent.harness.submit(prompt('late')));
        expect(Exit.isFailure(exit)).toBe(true);
        expect(Exit.isFailure(yield* agent.exitOf(agent.harness.run()))).toBe(true);
        // Closing twice is not a call on a closed harness: it has nothing left to release.
        yield* agent.close;
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});
