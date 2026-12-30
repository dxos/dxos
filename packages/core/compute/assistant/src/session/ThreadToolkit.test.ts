//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Queue from 'effect/Queue';
import * as Stream from 'effect/Stream';

import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, Filter } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';

import * as ThreadToolkit from './ThreadToolkit.ts';
import * as TrajectoryStore from './TrajectoryStore.ts';

const TestLayer = TestDatabaseLayer({ types: [Feed.Feed, Trajectory.Event] });

describe('ThreadToolkit', () => {
  it.live('waits called at once run one after another, so the log never hides one behind another', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* Feed.append(feed, [
        Trajectory.make({
          payload: { _tag: 'message', blocks: [{ _tag: 'text', text: 'hello' }] },
          sender: { role: 'user' },
        }),
      ]);
      const [own, other, first, second] = yield* Effect.forEach(['own', 'other', 'first', 'second'], (purpose) =>
        TrajectoryStore.openLightThread(feed, { purpose }),
      );
      // With a turn of their own, the threads waited for do not count as dead.
      yield* TrajectoryStore.beginTurn(feed, { thread: first });
      yield* TrajectoryStore.beginTurn(feed, { thread: second });
      const waitsOf = (thread: Trajectory.ThreadId) =>
        Effect.map(TrajectoryStore.read(feed), (events) =>
          events.flatMap((event) =>
            event.payload._tag === 'threadWait' && Trajectory.threadOf(event) === thread ? [event.payload.on] : [],
          ),
        );
      const changed = yield* Queue.sliding<void>(1);
      const events = yield* Feed.query(feed, Filter.type(Trajectory.Event), { branches: 'all' });
      yield* Effect.acquireRelease(
        Effect.sync(() => events.subscribe(() => Queue.offerUnsafe(changed, undefined), { fire: true })),
        (unsubscribe) => Effect.sync(unsubscribe),
      );
      const untilWaiting = (thread: Trajectory.ThreadId, count: number) =>
        Effect.gen(function* () {
          while ((yield* waitsOf(thread)).length < count) {
            yield* Queue.take(changed);
          }
        });
      const wait = (
        toolkit: Effect.Success<ReturnType<typeof ThreadToolkit.make>['handlers']>,
        on: Trajectory.ThreadId,
      ) =>
        toolkit.handle(ThreadToolkit.THREAD_WAIT, { thread: on }).pipe(
          Effect.flatMap((results) => Stream.runDrain(results)),
          Effect.forkChild({ startImmediately: true }),
        );

      const toolkit = yield* ThreadToolkit.make(feed, own, db).handlers;
      const firstWait = yield* wait(toolkit, first);
      const secondWait = yield* wait(toolkit, second);
      // Called last from a thread of its own: once its wait shows, one that ran beside the first would show too.
      const probe = yield* wait(yield* ThreadToolkit.make(feed, other, db).handlers, second);
      yield* untilWaiting(own, 1);
      yield* untilWaiting(other, 1);
      expect(yield* waitsOf(own)).toEqual([first]);

      yield* TrajectoryStore.closeThread(feed, first);
      yield* Fiber.join(firstWait);
      yield* untilWaiting(own, 2);
      yield* TrajectoryStore.closeThread(feed, second);
      yield* Fiber.join(secondWait);
      yield* Fiber.join(probe);
      expect(yield* waitsOf(own)).toEqual([first, second]);
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );
});
