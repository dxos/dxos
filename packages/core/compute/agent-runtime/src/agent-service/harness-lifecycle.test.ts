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
import {
  Alarm,
  ChatLock,
  Harness,
  type MakeTurnProducer,
  SessionStore,
  TrajectoryStore,
  makeAiSessionTurnProducer,
} from '@dxos/assistant';
import { storageServiceLayer } from '@dxos/compute-runtime';
import * as Reducer from '@dxos/compute/Reducer';
import * as SqlService from '@dxos/compute/SqlService';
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

/** A harness on a fresh conversation, or on `session`'s, stepped by the test in place of a process. */
const makeHarnessWith = Effect.fnUntraced(function* (
  options: Pick<Harness.HarnessOptions, 'makeTurnProducer'>,
  conversation?: AgentService.SessionHandle,
) {
  const session = conversation ?? (yield* AgentService.createSession());
  // The cells a process would be given, here for the one harness of the test.
  const storage = storageServiceLayer(yield* KeyValueStore.KeyValueStore, 'harness/');
  const services = yield* Effect.context<Exclude<Harness.Services, StorageService.StorageService>>();
  const provide = <A, E>(effect: Effect.Effect<A, E, Harness.Services>) =>
    effect.pipe(Effect.provideService(StorageService.StorageService, storage), Effect.provide(services), Effect.orDie);
  const harness = yield* provide(Harness.make({ chat: session.chat, feed: session.feed, host, ...options }));
  return {
    session,
    feed: session.feed,
    submit: (input: Harness.Input) => provide(harness.submit(input)),
    run: (limits?: Harness.RunLimits) => provide(harness.run(limits)),
    stop: provide(harness.stop),
    /** {@link stop}, reading the checkpoints of the feed from `store`. */
    stopWith: (store: SqlService.Service) =>
      provide(harness.stop.pipe(Effect.provideService(SqlService.SqlService, store))),
    close: provide(harness.close),
    exitOf: <A>(effect: Effect.Effect<A, Harness.HarnessClosedError, Harness.Services>) =>
      effect.pipe(Effect.provideService(StorageService.StorageService, storage), Effect.provide(services), Effect.exit),
    harness,
  };
});
const makeHarness = makeHarnessWith({});

/** A producer whose turns run `body` with the text they answer, in place of a model. */
const scripted =
  (body: (asked: string) => Effect.Effect<void>): MakeTurnProducer =>
  ({ feed }) =>
    Effect.succeed({
      getSkills: () => [],
      runTurn: ({ prompt, source }) => {
        const message = Message.make({
          sender: { role: 'user' },
          blocks: typeof prompt === 'string' ? [{ _tag: 'text', text: prompt }] : [...prompt],
        });
        return TrajectoryStore.turn(feed, { prompt: message, source }, () =>
          Effect.as(body(Message.extractText(message)), []),
        );
      },
    });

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

  it.live(
    'a stop withdraws before another process can take the chat, so it ends no turn that one runs',
    Effect.fnUntraced(
      function* (_) {
        const running = yield* Deferred.make<void>();
        const begun = yield* Deferred.make<void>();
        const finish = yield* Deferred.make<void>();
        const stopping = yield* makeHarnessWith({
          makeTurnProducer: scripted(() => Effect.andThen(Deferred.succeed(running, undefined), Effect.never)),
        });
        const { feed } = stopping;
        const took: string[] = [];
        const other = yield* makeHarnessWith(
          {
            makeTurnProducer: scripted((asked) => {
              took.push(asked);
              return asked === 'second'
                ? Effect.andThen(Deferred.succeed(begun, undefined), Deferred.await(finish))
                : Effect.void;
            }),
          },
          stopping.session,
        );
        yield* stopping.submit(prompt('first'));
        yield* stopping.submit(prompt('second'));
        const stopped = yield* Effect.forkChild(stopping.run());
        yield* Deferred.await(running);
        yield* other.submit(prompt('third'));
        const waiting = yield* Effect.forkChild(other.run());

        // A store that answers the stop only once the other process runs the queued prompt, if the stop lets it.
        const answer = yield* Deferred.make<void>();
        const store = yield* SqlService.SqlService.pipe(Effect.provide(SqlService.notAvailable));
        const stop = yield* stopping
          .stopWith({
            ...store,
            execute: (request) => Effect.andThen(Deferred.await(answer), store.execute(request)),
          })
          .pipe(Effect.forkChild);
        yield* Effect.raceFirst(Fiber.join(stop), Deferred.await(begun));
        yield* Deferred.succeed(answer, undefined);
        const withdrawn = yield* Fiber.join(stop);
        yield* Fiber.join(stopped);
        const events = yield* TrajectoryStore.read(feed);
        const cutOff = events.filter(({ payload }) => payload._tag === 'turnEnd' && payload.error === 'interrupted');
        // The turn the stop was for, and no other.
        expect({ took, cutOff: cutOff.length }).toEqual({ took: [], cutOff: 1 });
        expect(withdrawn).toHaveLength(3);

        yield* Deferred.succeed(finish, undefined);
        yield* Fiber.join(waiting);
        yield* other.submit(prompt('fourth'));
        yield* other.run();
        expect(took).toEqual(['fourth']);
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
