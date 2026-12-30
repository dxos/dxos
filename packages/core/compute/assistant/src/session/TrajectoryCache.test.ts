//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as SqlClient from 'effect/sql/SqlClient';

import * as Reducer from '@dxos/compute/Reducer';
import * as SqlService from '@dxos/compute/SqlService';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { layerMemory } from '@dxos/sql-sqlite/Platform';
import { Message } from '@dxos/types';

import * as Steps from '../harness/Steps.ts';
import * as TrajectoryCache from './TrajectoryCache.ts';
import * as TrajectoryStore from './TrajectoryStore.ts';

const say = (text: string, role: Trajectory.Role = 'assistant') =>
  Trajectory.make({ payload: { _tag: 'message', blocks: [{ _tag: 'text', text }] }, sender: { role } });

const SqlLayer = Layer.provideMerge(SqlService.layerGuarded, layerMemory);
const TestLayer = Layer.merge(TestDatabaseLayer({ types: [Feed.Feed, Message.Message, Trajectory.Event] }), SqlLayer);

const storedCount = (feed: Feed.Feed, reducer: { readonly id: string } = Reducer.prompt) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ count: number }>`
      SELECT count FROM trajectory_checkpoint
      WHERE trajectory = ${TrajectoryCache.trajectoryId(feed)} AND reducer = ${reducer.id}
    `;
    return rows[0]?.count;
  }).pipe(Effect.provide(SqlService.database({ name: 'trajectory-cache' })), Effect.orDie);

/** Appends `size` messages and has both large reducers fold them, as a turn of the agent does. */
const grow = Effect.fnUntraced(function* (feed: Feed.Feed, size: number) {
  yield* TrajectoryStore.append(
    feed,
    Array.from({ length: size }, (_, index) => say(`message ${index}`, index % 2 === 0 ? 'user' : 'assistant')),
  );
  yield* TrajectoryCache.load(feed, Reducer.thread);
  yield* TrajectoryCache.load(feed, Reducer.prompt);
});

/** The event counts the `thread` checkpoint was written at while the feed grew: each write stores the count it is of. */
const savesWhile = Effect.fnUntraced(function* (
  feed: Feed.Feed,
  { appends, size }: { readonly appends: number; readonly size: number },
) {
  const saves: number[] = [];
  let stored = yield* storedCount(feed, Reducer.thread);
  for (let index = 0; index < appends; index++) {
    yield* grow(feed, size);
    const now = yield* storedCount(feed, Reducer.thread);
    if (now !== undefined && now !== stored) {
      saves.push(now);
      stored = now;
    }
  }
  return saves;
});

describe('TrajectoryCache', () => {
  it.effect('resumes from the stored checkpoint and matches a full fold', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* TrajectoryStore.append(feed, [say('one'), say('two')]);

      const first = yield* TrajectoryCache.load(feed, Reducer.prompt);
      expect(first.count).toBe(2);
      expect(yield* storedCount(feed)).toBe(2);

      // One more event is folded in memory but not yet saved: saves are batched.
      yield* TrajectoryStore.append(feed, [say('three')]);
      const second = yield* TrajectoryCache.load(feed, Reducer.prompt);
      expect(second.count).toBe(3);
      expect(yield* storedCount(feed)).toBe(2);

      const full = Reducer.run(Reducer.prompt, yield* TrajectoryStore.read(feed));
      expect(second.state).toEqual(full.state);

      // A restarted process resumes from the stored checkpoint and folds what came after it.
      TrajectoryCache.forget(db);
      const restarted = yield* TrajectoryCache.load(feed, Reducer.prompt);
      expect(restarted.count).toBe(3);
      expect(restarted.state).toEqual(full.state);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a checkpoint that no longer decodes is rebuilt from the feed', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* TrajectoryStore.append(feed, [say('one')]);
      yield* TrajectoryCache.load(feed, Reducer.session);

      yield* Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`UPDATE trajectory_checkpoint SET state = 'not json'`;
      }).pipe(Effect.provide(SqlService.database({ name: 'trajectory-cache' })), Effect.orDie);

      yield* TrajectoryStore.append(feed, [say('two', 'user')]);
      TrajectoryCache.forget(db);
      const { state, count } = yield* TrajectoryCache.load(feed, Reducer.session);
      expect(count).toBe(2);
      expect(state.queue).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('steps folded before their changes were dated are folded again', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      const data = { id: 's1', title: 'Step', status: 'done', refs: [] };
      const event = Trajectory.make({
        created: '2026-01-01T00:00:00.000Z',
        payload: { _tag: 'custom', type: Steps.EVENT_TYPE, visible: false, data },
        sender: { role: 'assistant' },
      });
      yield* TrajectoryStore.append(feed, [event]);
      const { changed: _, ...undated } = Steps.View.fields;
      const before: Reducer.Durable<Omit<Steps.View, 'changed'>> = {
        id: 'steps@1',
        schema: Schema.Struct(undated),
        initial: { steps: [], tasks: [], timings: {} },
        step: (view, event) => {
          const { changed: _, ...next } = Steps.reducer.step({ ...view, changed: {} }, event);
          return next;
        },
      };
      yield* TrajectoryCache.load(feed, before);
      expect(yield* storedCount(feed, before)).toBe(1);

      TrajectoryCache.forget(db);
      const { state } = yield* TrajectoryCache.load(feed, Steps.reducer);
      expect(state.changed).toEqual({ s1: Date.parse(event.created) });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('saves the checkpoint again once enough events have been folded since the last save', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* TrajectoryStore.append(feed, [say('first')]);
      yield* TrajectoryCache.load(feed, Reducer.thread);
      expect(yield* storedCount(feed, Reducer.thread)).toBe(1);

      yield* TrajectoryStore.append(
        feed,
        Array.from({ length: 64 }, (_, index) => say(`more ${index}`)),
      );
      yield* TrajectoryCache.load(feed, Reducer.thread);
      expect(yield* storedCount(feed, Reducer.thread)).toBe(65);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a short conversation is saved every 64 events', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* grow(feed, 256);
      expect(yield* savesWhile(feed, { appends: 8, size: 32 })).toEqual([320, 384, 448, 512]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a long conversation is saved only once it has grown by an eighth', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* grow(feed, 1_024);
      expect(yield* savesWhile(feed, { appends: 9, size: 32 })).toEqual([1_152, 1_312]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a restart folds everything a long conversation has not saved yet', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* grow(feed, 1_024);
      yield* grow(feed, 127);
      expect(yield* storedCount(feed, Reducer.thread)).toBe(1_024);
      expect(yield* storedCount(feed, Reducer.prompt)).toBe(1_024);

      const events = yield* TrajectoryStore.read(feed);
      TrajectoryCache.forget(db);
      const thread = yield* TrajectoryCache.load(feed, Reducer.thread);
      expect(thread.count).toBe(1_151);
      expect(thread.state).toEqual(Reducer.run(Reducer.thread, events).state);
      const prompt = yield* TrajectoryCache.load(feed, Reducer.prompt);
      expect(prompt.state).toEqual(Reducer.run(Reducer.prompt, events).state);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('without SqlService it folds the whole feed', () =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const feed = db.add(Feed.make());
      yield* TrajectoryStore.append(feed, [say('one'), say('two')]);
      expect((yield* TrajectoryCache.load(feed, Reducer.thread)).state.items).toHaveLength(2);
    }).pipe(Effect.provide(TestDatabaseLayer({ types: [Feed.Feed, Message.Message, Trajectory.Event] }))),
  );
});
