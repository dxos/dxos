//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import * as TestClock from 'effect/testing/TestClock';

import * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Annotation, Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { DXN } from '@dxos/keys';
import { Message } from '@dxos/types';

import * as AiContext from './AiContext.ts';
import * as Alarm from './Alarm.ts';
import * as Legacy from './Legacy.ts';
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
    /** Joins a wait while its clock runs: it may still be reading the feed when the clock moves once. */
    const joinOnClock = <A>(fiber: Fiber.Fiber<A>) =>
      Effect.raceFirst(
        Fiber.join(fiber),
        TestClock.adjust('1 second').pipe(Effect.andThen(Effect.yieldNow), Effect.forever),
      );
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

    it.effect('goes by the turn that took the prompt, not by a later turn of its fork', () =>
      Effect.gen(function* () {
        const feed = yield* makeFeed;
        const base = yield* answer(feed, Exit.void);
        const fork = yield* TrajectoryStore.forkThread(feed, { from: base.prompt });
        const done = yield* answer(feed, undefined, fork);
        const waiting = yield* Effect.forkChild(TrajectoryStore.waitForAnswer(feed, done.prompt));
        yield* TestClock.adjust('1 minute');
        expect(waiting.pollUnsafe()).toBeUndefined();

        // The next turns start before the wait looks again.
        yield* TrajectoryStore.endTurn(feed, done.turn, Exit.void);
        const failed = yield* answer(feed, failure, fork);
        const running = yield* answer(feed, undefined, fork);
        expect(yield* joinOnClock(waiting)).toBe('done');

        const stillRunning = yield* Effect.forkChild(TrajectoryStore.waitForAnswer(feed, running.prompt));
        expect(yield* TrajectoryStore.waitForAnswer(feed, failed.prompt)).toBe('failed');
        expect(stillRunning.pollUnsafe()).toBeUndefined();
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect('an interrupted turn of a fork does not end the wait, as its prompt is run again', () =>
      Effect.gen(function* () {
        const feed = yield* makeFeed;
        const base = yield* answer(feed, Exit.void);
        const fork = yield* TrajectoryStore.forkThread(feed, { from: base.prompt });
        const { prompt } = yield* answer(feed, undefined, fork);
        yield* TrajectoryStore.resumeInterrupted(feed, { message: prompt });
        // Only a wait that goes on past the interrupted turn sees how the fork ended.
        yield* TrajectoryStore.closeThread(feed, fork, 'failed');
        expect(yield* TrajectoryStore.waitForAnswer(feed, prompt)).toBe('failed');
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
        expect(yield* joinOnClock(waiting)).toBe('done');

        const queued = Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'Later.' }] },
          sender: { role: 'user' },
        });
        yield* TrajectoryStore.append(feed, [queued]);
        const withdrawn = yield* Effect.forkChild(TrajectoryStore.waitForAnswer(feed, queued.id));
        yield* TestClock.adjust('1 minute');
        expect(withdrawn.pollUnsafe()).toBeUndefined();
        yield* TrajectoryStore.cancelPrompt(feed, queued.id);
        expect(yield* joinOnClock(withdrawn)).toBe('done');
      }).pipe(Effect.provide(TestLayer)),
    );
  });
});
