//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as TestClock from 'effect/testing/TestClock';

import * as Reducer from '@dxos/compute/Reducer';
import * as SqlService from '@dxos/compute/SqlService';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation, Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN } from '@dxos/keys';
import { Message } from '@dxos/types';

import * as AiContext from './AiContext.ts';
import * as Alarm from './Alarm.ts';
import * as Legacy from './Legacy.ts';
import * as Origins from './Origins.ts';
import * as SessionLink from './SessionLink.ts';
import * as TrajectoryStore from './TrajectoryStore.ts';

let clock = 0;
const message = (text: string, sender: 'user' | 'assistant' = 'user') =>
  Message.make({ created: new Date(clock++).toISOString(), sender, blocks: [{ _tag: 'text', text }] });

const texts = (messages: readonly Message.Message[]) => messages.map((item) => Message.extractText(item));

const TestLayer = TestDatabaseLayer({
  types: [Feed.Feed, Message.Message, SessionLink.SessionLink, Alarm.Alarm, AiContext.Binding, Trajectory.Event],
});

describe('TrajectoryStore', () => {
  it.live('a thread waits neither for itself nor for a thread that waits for it', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* Feed.append(feed, [
        Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'hello' }] },
          sender: { role: 'user' },
        }),
      ]);
      const [first, second, third] = yield* Effect.forEach(['first', 'second', 'third'], (purpose) =>
        TrajectoryStore.openLightThread(feed, { purpose }),
      );
      expect(yield* TrajectoryStore.waitForThread(feed, { turn: first, on: first })).toContain(
        'cannot wait for itself',
      );

      // No turn runs in these threads, which on its own would end the waits.
      const wait = (turn: Trajectory.ThreadId, on: Trajectory.ThreadId) =>
        TrajectoryStore.waitForThread(feed, { turn, on, idle: Number.POSITIVE_INFINITY }).pipe(
          Effect.forkChild({ startImmediately: true }),
        );
      const untilWaiting = (turn: Trajectory.ThreadId, on: Trajectory.ThreadId) =>
        TrajectoryStore.load(feed, Reducer.thread).pipe(
          Effect.repeat({
            until: ({ state }) => state.lanes.some(({ id, waitingOn }) => id === turn && waitingOn === on),
          }),
        );
      const firstWait = yield* wait(first, second);
      const secondWait = yield* wait(second, third);
      yield* untilWaiting(first, second);
      yield* untilWaiting(second, third);

      // The third is waited for through the second.
      expect(yield* TrajectoryStore.waitForThread(feed, { turn: third, on: first })).toContain('would never end');
      // Refused before it is recorded, so no reader ever sees the circle.
      const waits = (yield* TrajectoryStore.read(feed)).filter(({ payload }) => payload._tag === 'threadWait');
      expect(waits).toHaveLength(2);
      yield* TrajectoryStore.closeThread(feed, third);
      yield* Fiber.join(secondWait);
      yield* TrajectoryStore.closeThread(feed, second);
      yield* Fiber.join(firstWait);
    }).pipe(Effect.provide(TestLayer)),
  );

  const cutOffWrites: readonly {
    title: string;
    method: 'forkFeed' | 'appendToFeed';
    begin: (feed: Feed.Feed) => Effect.Effect<unknown, never, Database.Service>;
  }[] = [
    { title: 'a turn', method: 'forkFeed', begin: (feed) => TrajectoryStore.beginTurn(feed) },
    {
      title: 'a direct prompt',
      method: 'appendToFeed',
      begin: (feed) => TrajectoryStore.postPrompt(feed, message('direct')),
    },
  ];
  for (const { title, method, begin } of cutOffWrites) {
    it.live(`${title} cut off while it is written is still known as this device's`, () =>
      Effect.gen(function* () {
        const { db } = yield* Database.Service;
        const feed = db.add(Feed.make());
        yield* TrajectoryStore.append(feed, [
          Trajectory.make({
            payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'hello' }] },
            sender: { role: 'assistant' },
          }),
        ]);
        const written = yield* Deferred.make<void>();
        const answer = yield* Deferred.make<void>();
        const service = answerLate(db, method, written, answer);
        const cutOff = yield* begin(feed).pipe(Effect.provideService(Database.Service, service), Effect.forkChild);
        yield* Deferred.await(written);
        const stop = yield* Fiber.interrupt(cutOff).pipe(Effect.forkChild({ startImmediately: true }));
        yield* Deferred.succeed(answer, undefined);
        yield* Fiber.join(stop);

        const { state } = yield* TrajectoryStore.load(feed, Reducer.session);
        const left = [...state.turns, ...state.queue];
        expect(left).toHaveLength(1);
        // The record is per database, and this one stands before the other.
        const own = yield* Origins.locate(feed, left).pipe(Effect.provideService(Database.Service, service));
        expect([...own.here]).toEqual(left);
        yield* TrajectoryStore.endAbandonedThreads(feed, { pending: [] }).pipe(
          Effect.provideService(Database.Service, service),
        );
        expect((yield* TrajectoryStore.load(feed, Reducer.session)).state.turns).toEqual([]);
      }).pipe(Effect.provide(TestLayer)),
    );
  }

  it.live('a wait ended by a message before anyone saw it is recorded again', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* TrajectoryStore.append(feed, [
        Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'hello' }] },
          sender: { role: 'user' },
        }),
      ]);
      const [waiting, target] = yield* Effect.forEach(['waiting', 'target'], (purpose) =>
        TrajectoryStore.openLightThread(feed, { purpose }),
      );
      const isWait = ({ payload }: Trajectory.Event) => payload._tag === 'threadWait';
      const context = yield* Effect.context<Database.Service>();
      let written = false;
      // Another writer, whose message lands between the wait and the first look at it, which asks the store first.
      const write = Effect.gen(function* () {
        if (!written && (yield* TrajectoryStore.read(feed)).some(isWait)) {
          written = true;
          yield* TrajectoryStore.append(feed, [
            Trajectory.make({
              payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'From another tool.' }] },
              sender: { role: 'assistant' },
              thread: waiting,
            }),
          ]);
        }
      }).pipe(Effect.provide(context));
      const store = yield* SqlService.SqlService.pipe(Effect.provide(SqlService.notAvailable));
      yield* TrajectoryStore.waitForThread(feed, {
        turn: waiting,
        on: target,
        timeout: 1_000,
        idle: Number.POSITIVE_INFINITY,
      }).pipe(
        Effect.provideService(SqlService.SqlService, {
          ...store,
          begin: (request) => Effect.andThen(write, store.begin(request)),
          execute: (request) => Effect.andThen(write, store.execute(request)),
        }),
      );
      const { state } = yield* TrajectoryStore.load(feed, Reducer.thread);
      expect(written).toBe(true);
      expect(state.lanes.find(({ id }) => id === waiting)).toMatchObject({ status: 'waiting', waitingOn: target });
      expect((yield* TrajectoryStore.read(feed)).filter(isWait)).toHaveLength(2);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('processes that took up the same request do not wait for each other', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      const prompt = Trajectory.make({
        payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'status report' }] },
        sender: { role: 'user' },
      });
      yield* Feed.append(feed, [prompt]);
      const [first, twin, third] = yield* Effect.forEach(['first', 'twin', 'third'], (purpose) =>
        Effect.gen(function* () {
          const thread = yield* TrajectoryStore.openLightThread(feed, { purpose });
          const turn = yield* TrajectoryStore.beginTurn(feed, { thread });
          const source = Message.make({ sender: { role: 'user' }, blocks: [] });
          yield* TrajectoryStore.append(feed, TrajectoryStore.promptEvents(source, turn, { message: prompt.id }));
          return thread;
        }),
      );
      for (const [turn, on] of [
        [first, twin],
        [twin, first],
        [twin, third],
        [third, twin],
      ]) {
        expect(yield* TrajectoryStore.waitForThread(feed, { turn, on })).toContain('answers the same request');
      }
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('a wait does not end while a message between threads is still queued', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      const queue = (name?: string) =>
        Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'hello' }] },
          sender: { role: 'user', ...(name !== undefined ? { name } : {}) },
        });
      yield* TrajectoryStore.append(feed, [queue()]);
      const own = yield* TrajectoryStore.openLightThread(feed, { purpose: 'own' });
      const other = yield* TrajectoryStore.openLightThread(feed, { purpose: 'other' });
      const post = queue(TrajectoryStore.BETWEEN_THREADS);
      yield* TrajectoryStore.append(feed, [post]);
      const wait = () => TrajectoryStore.waitForThread(feed, { turn: own, on: other, idle: 0, timeout: 500 });
      expect(yield* wait()).toContain('is still running');
      yield* TrajectoryStore.cancelPrompt(feed, post.id);
      expect(yield* TrajectoryStore.waitForThread(feed, { turn: own, on: other, idle: 0 })).toContain(
        'Nothing works on thread',
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('a wait for a thread nothing works on ends without the timeout', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* Feed.append(feed, [
        Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'hello' }] },
          sender: { role: 'user' },
        }),
      ]);
      const own = yield* TrajectoryStore.openLightThread(feed, { purpose: 'own' });
      const unstarted = yield* TrajectoryStore.openLightThread(feed, { purpose: 'never started' });
      expect(yield* TrajectoryStore.waitForThread(feed, { turn: own, on: unstarted, idle: 0 })).toContain(
        'Nothing works on thread',
      );

      // A turn cut off with its process holds its thread open until the thread is ended for it.
      const cut = yield* TrajectoryStore.openLightThread(feed, { purpose: 'cut off' });
      yield* TrajectoryStore.beginTurn(feed, { thread: cut });
      const wait = yield* TrajectoryStore.waitForThread(feed, { turn: own, on: cut, idle: 0 }).pipe(
        Effect.forkChild({ startImmediately: true }),
      );
      yield* TrajectoryStore.endAbandonedThreads(feed, { pending: [] });
      expect(yield* Fiber.join(wait)).toContain('cut off');
      const { state } = yield* TrajectoryStore.load(feed, Reducer.thread);
      expect(state.lanes.map(({ status }) => status)).toEqual(['done', 'done', 'done']);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a legacy feed loads the history the annotation queue showed', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      const queued = message('queued then answered');
      Obj.update(queued, (queued) => {
        Annotation.set(queued, Legacy.QueuedAnnotation, true);
        Annotation.set(queued, Legacy.ConsumedAnnotation, true);
      });
      const pending = message('still queued');
      Obj.update(pending, (pending) => Annotation.set(pending, Legacy.QueuedAnnotation, true));
      yield* Feed.append(feed, [
        message('hello'),
        message('hi', 'assistant'),
        queued,
        message('queued then answered'),
        message('answer', 'assistant'),
        pending,
      ]);

      const history = yield* TrajectoryStore.history(feed);
      expect(texts(history)).toEqual(['hello', 'hi', 'queued then answered', 'answer']);

      const { state } = yield* TrajectoryStore.load(feed, Reducer.session);
      expect(state.queue).toEqual([pending.id]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a rewound legacy turn is not in the history', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      const first = message('first');
      yield* Feed.append(feed, [first, message('abandoned', 'assistant')]);
      yield* Feed.append(feed, [message('retried', 'assistant')], { parent: first.id });

      expect(texts(yield* TrajectoryStore.history(feed))).toEqual(['first', 'retried']);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('legacy bindings and alarms fold into session state', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      const target = db.add(Feed.make());
      const fired = Alarm.make({ wakeAt: 1 });
      Obj.update(fired, (fired) => Annotation.set(fired, Legacy.ConsumedAnnotation, true));
      const pending = Alarm.make({ wakeAt: 2, message: 'later' });
      yield* Feed.append(feed, [
        Obj.make(AiContext.Binding, {
          skills: { added: [], removed: [] },
          objects: { added: [Ref.make(target)], removed: [] },
        }),
        fired,
        pending,
      ]);

      const { state } = yield* TrajectoryStore.load(feed, Reducer.session);
      expect(state.objects.map((ref) => ref.uri)).toEqual([Ref.make(target).uri]);
      expect(state.alarms.map((alarm) => alarm.id)).toEqual([pending.id]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a legacy fork and new events on top of legacy records load as one conversation', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const source = db.add(Feed.make());
      const point = message('fork point', 'assistant');
      yield* Feed.append(source, [message('before'), point, message('after the fork point', 'assistant')]);

      const feed = db.add(Feed.make());
      yield* Feed.append(feed, [
        Obj.make(SessionLink.SessionLink, { feedRef: Ref.make(source), messageId: point.id }),
        message('legacy question'),
        message('legacy answer', 'assistant'),
      ]);

      // The format switched mid-conversation: a new prompt is queued, consumed by a turn, answered.
      const question = Trajectory.make({
        payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'new question' }] },
        sender: { role: 'user' },
      });
      yield* TrajectoryStore.append(feed, [question]);
      const turn = yield* TrajectoryStore.beginTurn(feed, {
        model: DXN.make('com.anthropic.model.claude-sonnet-5.default'),
      });
      yield* TrajectoryStore.append(
        feed,
        TrajectoryStore.promptEvents(Message.make({ id: question.id, sender: 'user', blocks: [] }), turn, {
          message: question.id,
        }),
      );
      yield* TrajectoryStore.appendMessages(
        feed,
        [Message.make({ sender: 'assistant', blocks: [{ _tag: 'text', text: 'new answer' }] })],
        { thread: turn },
      );
      yield* TrajectoryStore.endTurn(feed, turn, Exit.void);

      expect(texts(yield* TrajectoryStore.history(feed))).toEqual([
        'before',
        'fork point',
        'legacy question',
        'legacy answer',
        'new question',
        'new answer',
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('an answer ends at the next turn, not at a prompt its own turn took up', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(TrajectoryStore.makeFeed());
      const typed = (text: string) =>
        Trajectory.make({ payload: { _tag: 'message', blocks: [{ _tag: 'text', text }] }, sender: { role: 'user' } });
      const consume = (event: Trajectory.Event, thread?: Trajectory.ThreadId) =>
        Trajectory.make({
          payload: { _tag: 'promptConsume', message: event.id },
          sender: { role: 'assistant' },
          thread,
        });
      const says = (text: string, thread?: Trajectory.ThreadId) =>
        Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text }] },
          sender: { role: 'assistant' },
          thread,
        });

      const [first, steered, second, refused, queued] = ['first', 'steered', 'second', 'refused', 'queued'].map(typed);
      yield* TrajectoryStore.append(feed, [first]);
      const one = yield* TrajectoryStore.beginTurn(feed);
      yield* TrajectoryStore.append(feed, [consume(first, one), says('Looking.', one)]);
      yield* TrajectoryStore.append(feed, [steered, consume(steered, one), says('Both done.', one)]);
      yield* TrajectoryStore.append(feed, [second]);
      const two = yield* TrajectoryStore.beginTurn(feed);
      yield* TrajectoryStore.append(feed, [consume(second, two), says('Second done.', two)]);
      // A reply written without a turn.
      yield* TrajectoryStore.append(feed, [refused, consume(refused), says('Nobody of that name.'), queued]);

      const answers = yield* Effect.forEach([first, steered, second, refused, queued], ({ id }) =>
        TrajectoryStore.answerTo(feed, id),
      );
      expect(answers).toEqual(['Both done.', 'Both done.', 'Second done.', 'Nobody of that name.', undefined]);
    }).pipe(Effect.provide(TestLayer)),
  );

  describe('waitForAnswer', () => {
    /** Queues a prompt and has a turn take it: in `thread` where one is named, else on main. */
    const answer = Effect.fnUntraced(function* (
      feed: Feed.Feed,
      exit?: Exit.Exit<void, Error>,
      thread?: Trajectory.ThreadId,
    ) {
      const prompt = Trajectory.make({
        payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'Do it.' }] },
        sender: { role: 'user' },
        thread,
      });
      yield* TrajectoryStore.append(feed, [prompt]);
      const turn = yield* TrajectoryStore.beginTurn(feed, { thread });
      yield* TrajectoryStore.append(feed, [
        Trajectory.make({
          payload: { _tag: 'promptConsume', message: prompt.id },
          sender: { role: 'assistant' },
          thread: turn,
        }),
      ]);
      if (exit) {
        yield* TrajectoryStore.endTurn(feed, turn, exit);
      }
      return { prompt: prompt.id, turn };
    });
    const failure = Exit.die(new Error('The model is down.'));
    const makeFeed = Effect.map(Database.Service, ({ db }) => db.add(TrajectoryStore.makeFeed()));

    it.effect('tells a turn that failed from one that is done, on main and in a fork', () =>
      Effect.gen(function* () {
        const feed = yield* makeFeed;
        const done = yield* answer(feed, Exit.void);
        const failed = yield* answer(feed, failure);
        const fork = yield* TrajectoryStore.forkThread(feed, { from: done.prompt });
        const forkDone = yield* answer(feed, Exit.void, fork);
        const forkFailed = yield* answer(feed, failure, fork);

        const ends = yield* Effect.forEach([done, failed, forkDone, forkFailed], ({ prompt }) =>
          TrajectoryStore.waitForAnswer(feed, prompt),
        );
        expect(ends).toEqual(['done', 'failed', 'done', 'failed']);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect('waits while the prompt is queued and while its turn runs', () =>
      Effect.gen(function* () {
        const feed = yield* makeFeed;
        const { prompt, turn } = yield* answer(feed);
        const waiting = yield* Effect.forkChild(TrajectoryStore.waitForAnswer(feed, prompt));
        yield* TestClock.adjust('1 minute');
        expect(waiting.pollUnsafe()).toBeUndefined();
        yield* TrajectoryStore.endTurn(feed, turn, Exit.void);
        yield* TestClock.adjust('1 minute');
        expect(yield* Fiber.join(waiting)).toBe('done');

        const queued = Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'Later.' }] },
          sender: { role: 'user' },
        });
        yield* TrajectoryStore.append(feed, [queued]);
        const withdrawn = yield* Effect.forkChild(TrajectoryStore.waitForAnswer(feed, queued.id));
        yield* TestClock.adjust('1 minute');
        expect(withdrawn.pollUnsafe()).toBeUndefined();
        yield* TrajectoryStore.cancelPrompt(feed, queued.id);
        yield* TestClock.adjust('1 minute');
        expect(yield* Fiber.join(withdrawn)).toBe('done');
      }).pipe(Effect.provide(TestLayer)),
    );
  });
});

/** The database with the answer of a write held back once it is on the feed, as when the host is slow to reply. */
const answerLate = (
  db: Database.Database,
  method: 'forkFeed' | 'appendToFeed',
  written: Deferred.Deferred<void>,
  answer: Deferred.Deferred<void>,
) =>
  Database.makeService(
    new Proxy(db, {
      get: (target, key) => {
        const value = Reflect.get(target, key, target);
        if (typeof value !== 'function') {
          return value;
        }
        return key === method
          ? async (...args: unknown[]) => {
              const result = await Reflect.apply(value, target, args);
              await EffectEx.runPromise(Effect.andThen(Deferred.succeed(written, undefined), Deferred.await(answer)));
              return result;
            }
          : value.bind(target);
      },
    }),
  );
