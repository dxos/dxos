//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';

import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed } from '@dxos/echo';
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
      const [own, first, second] = yield* Effect.forEach(['own', 'first', 'second'], (purpose) =>
        TrajectoryStore.openLightThread(feed, { purpose }),
      );
      // With a turn of their own, the threads waited for do not count as dead.
      yield* TrajectoryStore.beginTurn(feed, { thread: first });
      yield* TrajectoryStore.beginTurn(feed, { thread: second });
      const waits = Effect.map(TrajectoryStore.read(feed), (events) =>
        events.flatMap(({ payload }) => (payload._tag === 'threadWait' ? [payload.on] : [])),
      );

      const toolkit = yield* ThreadToolkit.make(feed, own, db).handlers;
      const both = yield* Effect.forEach(
        [first, second],
        (thread) =>
          toolkit
            .handle(ThreadToolkit.THREAD_WAIT, { thread })
            .pipe(Effect.flatMap((results) => Stream.runDrain(results))),
        { concurrency: 'unbounded' },
      ).pipe(Effect.forkChild);
      yield* waits.pipe(Effect.delay('50 millis'), Effect.repeat({ until: (recorded) => recorded.length > 0 }));
      yield* Effect.sleep('200 millis');
      expect(yield* waits).toEqual([first]);

      yield* TrajectoryStore.closeThread(feed, first);
      yield* waits.pipe(Effect.delay('50 millis'), Effect.repeat({ until: (recorded) => recorded.length > 1 }));
      yield* TrajectoryStore.closeThread(feed, second);
      yield* Fiber.join(both);
      expect(yield* waits).toEqual([first, second]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
