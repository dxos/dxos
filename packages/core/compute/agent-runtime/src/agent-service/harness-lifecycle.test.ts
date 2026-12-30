//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Clock from 'effect/Clock';
import * as Context from 'effect/Context';
import * as Deferred from 'effect/Deferred';
import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import { afterEach, expect, vi } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import {
  Alarm,
  ChatLock,
  Harness,
  type MakeTurnProducer,
  Origins,
  SessionStore,
  TrajectoryStore,
  makeAiSessionTurnProducer,
} from '@dxos/assistant';
import { storageServiceLayer } from '@dxos/compute-runtime';
import * as Cancellation from '@dxos/compute/Cancellation';
import * as Process from '@dxos/compute/Process';
import * as Reducer from '@dxos/compute/Reducer';
import * as SqlService from '@dxos/compute/SqlService';
import * as StorageService from '@dxos/compute/StorageService';
import * as Trace from '@dxos/compute/Trace';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Filter } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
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
  options: Pick<Harness.HarnessOptions, 'delegationStrategy' | 'makeTurnProducer' | 'threading'> &
    Partial<Pick<Harness.HarnessOptions, 'host'>>,
  conversation?: AgentService.SessionHandle,
  store?: SqlService.Service,
) {
  const session = conversation ?? (yield* AgentService.createSession());
  // The cells a process would be given, here for the one harness of the test.
  const storage = storageServiceLayer(yield* KeyValueStore.KeyValueStore, 'harness/');
  const given = yield* Effect.context<Exclude<Harness.Services, StorageService.StorageService>>();
  // What the activity line of the chat was told, in order.
  const phases: string[] = [];
  const traced = Context.add(given, Trace.TraceService, {
    write: (event, payload) => {
      const written = { type: event.key, data: payload, timestamp: 0 };
      if (Trace.isOfType(Trace.RequestPhase, written)) {
        phases.push(written.data.phase);
      }
    },
  });
  const services = store ? Context.add(traced, SqlService.SqlService, store) : traced;
  const provide = <A, E>(effect: Effect.Effect<A, E, Harness.Services>) =>
    effect.pipe(Effect.provideService(StorageService.StorageService, storage), Effect.provide(services), Effect.orDie);
  const harness = yield* provide(Harness.make({ chat: session.chat, feed: session.feed, host, ...options }));
  return {
    session,
    phases,
    feed: session.feed,
    submit: (input: Harness.Input) => provide(harness.submit(input)),
    run: (limits?: Harness.RunLimits) => provide(harness.run(limits)),
    discardInherited: provide(harness.discardInherited),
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
  (
    body: (
      asked: string,
      steer: Effect.Effect<readonly Message.Message[], never, Database.Service>,
    ) => Effect.Effect<unknown, never, Database.Service>,
  ): MakeTurnProducer =>
  ({ feed }) =>
    Effect.succeed({
      getSkills: () => [],
      runTurn: ({ prompt, source, steer = Effect.succeed([]) }) => {
        const message = Message.make({
          sender: { role: 'user' },
          blocks: typeof prompt === 'string' ? [{ _tag: 'text', text: prompt }] : [...prompt],
        });
        return TrajectoryStore.turn(feed, { prompt: message, source }, () =>
          Effect.as(body(Message.extractText(message), steer), []),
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

const POEM = 'Write a poem.';

/** A chat whose page went away in the middle of the turn that answers {@link POEM}, beside a turn of another device. */
const cutOff = Effect.fnUntraced(function* (store?: SqlService.Service) {
  const session = yield* AgentService.createSession();
  const { db } = yield* Database.Service;
  const mine = prompt(POEM).message;
  const here = Effect.gen(function* () {
    yield* new SessionStore().enqueueMessage(session.feed, mine);
    const turn = yield* TrajectoryStore.beginTurn(session.feed);
    yield* TrajectoryStore.append(session.feed, TrajectoryStore.promptEvents(mine, turn, { message: mine.id }));
    return turn;
  });
  const turn = yield* store ? here.pipe(Effect.provideService(SqlService.SqlService, store)) : here;

  const theirs = Trajectory.make({
    payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'Asked on the other device.' }] },
    sender: { role: 'user' },
  });
  yield* TrajectoryStore.append(session.feed, [theirs]);
  const [at] = yield* Feed.walk(session.feed, Filter.type(Trajectory.Event), { branch: null, order: 'desc' }).run;
  const alive = Trajectory.ThreadId.make(
    yield* Feed.fork(
      session.feed,
      [Trajectory.make({ payload: { _tag: 'turnBegin' }, sender: { role: 'assistant' } })],
      { at },
    ),
  );
  yield* TrajectoryStore.append(session.feed, [
    Trajectory.make({
      payload: { _tag: 'promptConsume', message: theirs.id },
      sender: { role: 'assistant' },
      thread: alive,
    }),
  ]);
  Origins.forget(db);
  return { session, turn, alive };
});

/** The device's store, whose record of what the device began fails to answer the next `failures` requests. */
const unreliable = Effect.gen(function* () {
  const context = yield* Layer.build(SqlService.layerGuarded.pipe(Layer.provide(layerMemory), Layer.orDie));
  const store = Context.get(context, SqlService.SqlService);
  const none = yield* SqlService.SqlService.pipe(Effect.provide(SqlService.notAvailable));
  const state = { failures: 0 };
  const answering = (database: string) => {
    if (database !== 'origins' || state.failures === 0) {
      return store;
    }
    state.failures--;
    return none;
  };
  const service: SqlService.Service = {
    ...store,
    execute: (request) => Effect.suspend(() => answering(request.database).execute(request)),
    begin: (request) => Effect.suspend(() => answering(request.database).begin(request)),
  };
  return { state, service };
});

/** A prompt another device queued, which this one has no record of. */
const queueElsewhere = Effect.fnUntraced(function* (feed: Feed.Feed, content: string) {
  const queued = Trajectory.make({
    payload: { _tag: 'message', blocks: [{ _tag: 'text', text: content }] },
    sender: { role: 'user' },
  });
  yield* TrajectoryStore.append(feed, [queued]);
  return queued.id;
});

/** The prompts no turn has taken up. */
const queue = (feed: Feed.Feed) =>
  Effect.map(new SessionStore().loadQueued(feed), (queued) => queued.map(({ id }) => id));

const openTurns = (feed: Feed.Feed) =>
  Effect.map(TrajectoryStore.load(feed, Reducer.session), ({ state }) => state.turns);

describe('Harness lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.live(
    'a prompt that may have been stopped stays held while the browser refuses its locks',
    Effect.fnUntraced(
      function* (_) {
        const { db } = yield* Database.Service;
        const { state, service } = yield* unreliable;
        const session = yield* AgentService.createSession();
        const took: string[] = [];
        const makeTurnProducer = scripted((asked) => Effect.sync(() => took.push(asked)));
        const before = yield* makeHarnessWith({ makeTurnProducer }, session, service);
        yield* before.submit(prompt('Left behind.'));
        yield* before.close;
        Origins.forget(db);

        state.failures = Number.POSITIVE_INFINITY;
        const next = yield* makeHarnessWith({ makeTurnProducer }, session, service);
        yield* next.discardInherited;
        vi.stubGlobal('location', { href: 'http://composer.example/' });
        vi.stubGlobal('navigator', { locks: { request: () => Promise.reject(new Error('refused')) } });
        yield* next.run();
        yield* next.run();
        expect(took).toEqual([]);

        vi.unstubAllGlobals();
        state.failures = 0;
        yield* next.run();
        expect(took).toEqual([]);
        expect(yield* queue(session.feed)).toEqual([]);
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'while the record of what this device began cannot be read, no open turn is run again; ours is once it can',
    Effect.fnUntraced(
      function* (_) {
        const { state, service } = yield* unreliable;
        const { session, turn, alive } = yield* cutOff(service);
        const took: string[] = [];
        const makeTurnProducer = scripted((asked) => Effect.sync(() => took.push(asked)));

        state.failures = Number.POSITIVE_INFINITY;
        const agent = yield* makeHarnessWith({ makeTurnProducer }, session, service);
        yield* agent.run();
        yield* agent.submit(prompt('Hello.'));
        const wake = yield* agent.run();
        expect(took).toEqual(['Hello.']);
        expect(yield* openTurns(session.feed)).toEqual([turn, alive]);
        // It asks the host to look again, and is not done.
        expect(wake.at).toBeGreaterThan(Date.now());
        expect(wake.settled).toBe(false);

        state.failures = 0;
        const done = yield* agent.run();
        expect(took).toEqual(['Hello.', POEM]);
        expect(yield* openTurns(session.feed)).toEqual([alive]);
        expect(done).toEqual({ settled: true });
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a turn whose record is read only after the prompts were is not ended as abandoned, and its prompt runs',
    Effect.fnUntraced(
      function* (_) {
        const { state, service } = yield* unreliable;
        const { session, alive } = yield* cutOff(service);
        const took: string[] = [];
        // The read as the harness is built, and the one its cleanup begins with.
        state.failures = 2;
        const agent = yield* makeHarnessWith(
          { makeTurnProducer: scripted((asked) => Effect.sync(() => took.push(asked))) },
          session,
          service,
        );
        while (state.failures > 0) {
          yield* Effect.yieldNow;
        }
        yield* agent.run();
        expect(took).toEqual([POEM]);
        expect(yield* openTurns(session.feed)).toEqual([alive]);
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a prompt a new process should drop is dropped once the record tells that it is ours',
    Effect.fnUntraced(
      function* (_) {
        const { state, service } = yield* unreliable;
        const { session, turn, alive } = yield* cutOff(service);
        const took: string[] = [];
        const makeTurnProducer = scripted((asked) => Effect.sync(() => took.push(asked)));

        state.failures = Number.POSITIVE_INFINITY;
        const agent = yield* makeHarnessWith({ makeTurnProducer }, session, service);
        yield* agent.discardInherited;
        expect(yield* openTurns(session.feed)).toEqual([turn, alive]);

        state.failures = 0;
        yield* agent.run();
        expect(took).toEqual([]);
        expect(yield* openTurns(session.feed)).toEqual([alive]);
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a queued prompt a new process should drop does not run while the record cannot be read, and is dropped after',
    Effect.fnUntraced(
      function* (_) {
        const { db } = yield* Database.Service;
        const { state, service } = yield* unreliable;
        const session = yield* AgentService.createSession();
        const old = prompt(POEM).message;
        yield* new SessionStore()
          .enqueueMessage(session.feed, old)
          .pipe(Effect.provideService(SqlService.SqlService, service));
        const theirs = yield* queueElsewhere(session.feed, 'Queued on the other device.');
        Origins.forget(db);
        const took: string[] = [];
        // The turn takes up what is queued meanwhile, as one of the agent's does at a step boundary.
        const makeTurnProducer = scripted((asked, steer) =>
          Effect.map(steer, (steered) => took.push(asked, ...steered.map(Message.extractText))),
        );

        state.failures = Number.POSITIVE_INFINITY;
        const agent = yield* makeHarnessWith({ makeTurnProducer }, session, service);
        yield* agent.discardInherited;
        yield* agent.submit(prompt('Hello.'));
        const wake = yield* agent.run();
        expect(took).toEqual(['Hello.']);
        expect(yield* queue(session.feed)).toEqual([old.id, theirs]);
        // The reader sees that the agent waits, not that it still works on the reply.
        expect(agent.phases.at(-1)).toBe('sleeping');
        expect(wake.at).toBeGreaterThan(Date.now());
        expect(wake.settled).toBe(false);

        state.failures = 0;
        yield* agent.run();
        // The other device's was never ours to drop.
        expect(took).toEqual(['Hello.', 'Queued on the other device.']);
        expect(yield* queue(session.feed)).toEqual([]);
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'what a stop could not withdraw, as the record could not be read, never runs, in this process or the next',
    Effect.fnUntraced(
      function* (_) {
        const { db } = yield* Database.Service;
        const { state, service } = yield* unreliable;
        const session = yield* AgentService.createSession();
        const idle = scripted(() => Effect.void);
        const before = yield* makeHarnessWith({ makeTurnProducer: idle }, session, service);
        yield* before.submit(prompt('first'));
        yield* before.submit(prompt('second'));
        yield* queueElsewhere(session.feed, 'Queued on the other device.');
        yield* before.close;
        Origins.forget(db);

        state.failures = Number.POSITIVE_INFINITY;
        const running = yield* Deferred.make<void>();
        const makeTurnProducer = scripted(() => Effect.andThen(Deferred.succeed(running, undefined), Effect.never));
        const revived = yield* makeHarnessWith({ makeTurnProducer }, session, service);
        const run = yield* Effect.forkChild(revived.run());
        yield* Deferred.await(running);
        const left = yield* queue(session.feed);
        expect(left).toHaveLength(2);
        yield* revived.stop;
        yield* Fiber.join(run);
        yield* revived.run();
        // Neither may be withdrawn, as either may be another device's.
        expect(yield* queue(session.feed)).toEqual(left);
        yield* revived.close;

        const took: string[] = [];
        const next = yield* makeHarnessWith(
          { makeTurnProducer: scripted((asked) => Effect.sync(() => took.push(asked))) },
          session,
          service,
        );
        yield* next.discardInherited;
        yield* next.run();
        expect(took).toEqual([]);
        state.failures = 0;
        yield* next.run();
        expect(took).toEqual(['Queued on the other device.']);
        expect(yield* queue(session.feed)).toEqual([]);
      },
      Effect.scoped,
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.live(
    'a host that keeps no record goes on with the turn that was cut off',
    Effect.fnUntraced(
      function* (_) {
        const { session, turn } = yield* cutOff();
        const took: string[] = [];
        const agent = yield* makeHarnessWith(
          { makeTurnProducer: scripted((asked) => Effect.sync(() => took.push(asked))) },
          session,
        );
        yield* agent.run();
        expect(took).toContain(POEM);
        expect(yield* openTurns(session.feed)).not.toContain(turn);
      },
      Effect.provide(layer()),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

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
    'a prompt that lands as a turn ends is due at once, not at the alarm set for later',
    Effect.fnUntraced(
      function* (_) {
        let landing: Effect.Effect<unknown> = Effect.void;
        // Asked once the turn has ended and the queue was read.
        const agent = yield* makeHarnessWith({
          delegationStrategy: {
            reconcile: () => Effect.suspend(() => landing).pipe(Effect.as([])),
            onComplete: () => Effect.void,
          },
        });
        const { feed } = agent;
        yield* new SessionStore().setAlarm(feed, {
          wakeAt: (yield* Clock.currentTimeMillis) + 60 * 60_000,
          message: 'much later',
        });
        yield* agent.submit(prompt('first'));
        landing = Effect.suspend(() => {
          landing = Effect.void;
          return agent.submit(prompt('second'));
        });

        const wake = yield* agent.run({ steps: 1 });
        expect(yield* replies(feed)).toEqual(['Reply 1.']);
        expect(wake.at).toBeLessThanOrEqual(yield* Clock.currentTimeMillis);
        yield* agent.run();
        expect(yield* replies(feed)).toEqual(['Reply 1.', 'Reply 2.']);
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
    'a prompt sent while a stop runs is still due after it',
    Effect.fnUntraced(
      function* (_) {
        let sent = Effect.void;
        const child = Process.ID.make('child');
        const agent = yield* makeHarnessWith({
          // The stop ends the children after it has withdrawn what was queued.
          host: { ...host, stopChild: () => Effect.suspend(() => sent) },
          delegationStrategy: {
            reconcile: () => Effect.succeed([{ id: 'task', spawn: Effect.succeed(child) }]),
            onComplete: () => Effect.void,
          },
        });
        yield* agent.submit(prompt('first'));
        yield* agent.run({ steps: 1 });
        sent = Effect.asVoid(agent.submit(prompt('second')));

        yield* agent.stop;
        expect(agent.harness.wake().at).toBeLessThanOrEqual(yield* Clock.currentTimeMillis);
        yield* agent.run({ steps: 1 });
        expect(yield* replies(agent.feed)).toEqual(['Reply 1.', 'Reply 2.']);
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

  it.live(
    'a cancellation while the harness is built counts from when it came',
    Effect.fnUntraced(
      function* (_) {
        const cancelled = new AbortController();
        const asked = prompt('first');
        const idle = scripted(() => Effect.void);
        const makeTurnProducer: MakeTurnProducer = (context) =>
          Effect.suspend(() => {
            cancelled.abort();
            return idle(context);
          });
        const agent = yield* makeHarnessWith({
          makeTurnProducer: idle,
          threading: { tenants: [{ name: 'other', makeTurnProducer }] },
        }).pipe(Effect.provideService(Cancellation.Service, { signal: cancelled.signal }));
        yield* agent.submit(asked);
        yield* agent.close;
        expect((yield* new SessionStore().loadPending(agent.feed)).pendingMessages).toEqual([]);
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
