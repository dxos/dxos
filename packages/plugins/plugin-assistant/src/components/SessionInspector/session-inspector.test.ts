//
// Copyright 2026 DXOS.org
//

import { describe, it, test } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';

import { TrajectoryStore } from '@dxos/assistant';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed, type Obj } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Message } from '@dxos/types';

import { makeSessionTrajectory } from '../../chat-model/session-trajectory.ts';
import { seedSessionThreads } from '../../testing/session-threads.ts';
import {
  type InspectorLabels,
  type InspectorNode,
  UNOWNED_GROUP_ID,
  buildInspectorTree,
  computeUsage,
  listThreads,
  selectThreadEvents,
  selectThreadMessages,
} from './session-inspector.ts';

const TestLayer = TestDatabaseLayer({ types: [Feed.Feed, Message.Message, Trajectory.Event] });

const labels: InspectorLabels = { unowned: 'Unowned', main: 'Main', thread: (kind) => kind };

describe('threads', () => {
  it.effect('lists main and the threads opened from it, but no turns', ({ expect }) =>
    Effect.gen(function* () {
      const { light, fresh, view } = yield* readSeeded;
      expect(listThreads(view.lanes)).toEqual([
        { kind: 'main', status: 'idle' },
        { id: light, kind: 'light', status: 'done', purpose: 'Check the weather' },
        { id: fresh, kind: 'fresh', status: 'running', purpose: 'Research ferns' },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('main is running while one of its turns is', ({ expect }) =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const feed = yield* Database.add(Feed.make());
      yield* TrajectoryStore.appendExchange(feed, { prompt: 'hello', reply: 'hi' });
      yield* TrajectoryStore.beginTurn(feed);
      const items: readonly Obj.Unknown[] = yield* TrajectoryStore.read(feed);
      const { lanes } = registry.get(makeSessionTrajectory(Atom.make(items)).view);
      expect(listThreads(lanes)).toEqual([{ kind: 'main', status: 'running' }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('main has failed from a turn that ended in an error until the next turn', ({ expect }) =>
    Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make());
      const readMain = Effect.gen(function* () {
        const items: readonly Obj.Unknown[] = yield* TrajectoryStore.read(feed);
        const { lanes } = AtomRegistry.make().get(makeSessionTrajectory(Atom.make(items)).view);
        return listThreads(lanes).map(({ kind, status }) => [kind, status]);
      });

      yield* TrajectoryStore.appendExchange(feed, { prompt: 'hello', reply: 'hi' });
      const turn = yield* TrajectoryStore.beginTurn(feed);
      yield* TrajectoryStore.endTurn(feed, turn, Exit.fail('No connection.'));
      expect(yield* readMain).toEqual([['main', 'failed']]);

      const retry = yield* TrajectoryStore.beginTurn(feed);
      expect(yield* readMain).toEqual([['main', 'running']]);
      yield* TrajectoryStore.endTurn(feed, retry, Exit.void);
      expect(yield* readMain).toEqual([['main', 'idle']]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('shows each message in the one thread that wrote it', ({ expect }) =>
    Effect.gen(function* () {
      const { light, fresh, view } = yield* readSeeded;
      expect(texts(selectThreadMessages(view.messages, view))).toEqual([
        'What is in the garden?',
        'A fern and a rose.',
        'Write a watering plan.',
        'Water the fern daily and the rose weekly.',
        'Now order the seeds.',
      ]);
      expect(texts(selectThreadMessages(view.messages, view, light))).toEqual([
        'Will it rain tomorrow?',
        'Rain is likely in the morning.',
      ]);
      expect(texts(selectThreadMessages(view.messages, view, fresh))).toEqual([
        'Research how much water a fern needs.',
        'Ferns want moist soil at all times.',
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('splits the events between the threads without losing any', ({ expect }) =>
    Effect.gen(function* () {
      const { light, fresh, events, thread } = yield* readSeeded;
      const parts = [undefined, light, fresh].map((id) => selectThreadEvents(events, thread, id));
      expect(
        parts
          .flat()
          .map(({ id }) => id)
          .sort(),
      ).toEqual(events.map(({ id }) => id).sort());
      expect(parts[1].map(({ payload }) => payload._tag)).toEqual([
        'threadOpen',
        'turnBegin',
        'promptConsume',
        'message',
        'turnEnd',
        'threadMerge',
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('keeps what the agent still has to do in the session state', ({ expect }) =>
    Effect.gen(function* () {
      const { session } = yield* readSeeded;
      expect(session.queue).toHaveLength(1);
      expect(session.alarms.map(({ message }) => message)).toEqual(['Check the soil.']);
      expect(session.turns).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe('computeUsage', () => {
  it.effect('adds up the calls of each turn, and all turns together', ({ expect }) =>
    Effect.gen(function* () {
      const { events } = yield* readSeeded;
      const { turns, total } = computeUsage(events);
      expect(turns.map(({ calls, input, cacheRead, output }) => ({ calls, input, cacheRead, output }))).toEqual([
        { calls: 2, input: 2_100, cacheRead: 900, output: 100 },
        { calls: 1, input: 1_300, cacheRead: 1_100, output: 80 },
        { calls: 1, input: 1_200, cacheRead: 1_000, output: 20 },
        { calls: 1, input: 300, cacheRead: 0, output: 30 },
      ]);
      expect(turns.every(({ finishReason }) => finishReason === 'stop')).toBe(true);
      expect(total).toEqual({ calls: 5, input: 4_900, cacheRead: 3_000, cacheWrite: 0, output: 230 });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('counts one thread alone', ({ expect }) =>
    Effect.gen(function* () {
      const { light, events, thread } = yield* readSeeded;
      expect(computeUsage(selectThreadEvents(events, thread, light)).total.input).toBe(1_200);
    }).pipe(Effect.provide(TestLayer)),
  );

  test('reads the usage on the end of a turn only when its messages report none', ({ expect }) => {
    const turn = (name: string, blocks: Trajectory.Message['blocks']) => {
      const thread = Trajectory.ThreadId.make(name);
      const event = (payload: Trajectory.Payload) =>
        Trajectory.make({ payload, sender: { role: 'assistant' }, thread });
      return [
        event({ _tag: 'turnBegin' }),
        event({ _tag: 'message', blocks }),
        event({ _tag: 'turnEnd', finishReason: 'stop', usage: { inputTokens: 7, outputTokens: 1 } }),
      ];
    };
    const { turns } = computeUsage([
      ...turn('silent', [{ _tag: 'text', text: 'done' }]),
      ...turn('counted', [{ _tag: 'stats', usage: { inputTokens: 5, outputTokens: 2 } }]),
    ]);
    expect(turns.map(({ input, output }) => [input, output])).toEqual([
      [7, 1],
      [5, 2],
    ]);
  });

  test('a call recorded outside any turn is counted apart', ({ expect }) => {
    const { turns, total } = computeUsage([
      Trajectory.make({
        payload: { _tag: 'message', blocks: [{ _tag: 'stats', usage: { inputTokens: 3, outputTokens: 1 } }] },
        sender: { role: 'assistant' },
      }),
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0].turn).toBeUndefined();
    expect(total.input).toBe(3);
  });
});

describe('buildInspectorTree', () => {
  test('nests sessions under their agent, newest first, and groups the others', ({ expect }) => {
    const root = buildInspectorTree({
      agents: [
        { id: 'b', label: 'Bea' },
        { id: 'a', label: 'Ada' },
      ],
      sessions: [
        { id: '1', label: 'first', agent: 'a' },
        { id: '2', label: 'second', agent: 'a' },
        { id: '3', label: 'loose' },
        { id: '4', label: 'orphan', agent: 'deleted' },
      ],
      threads: new Map([
        [
          '2',
          [
            { kind: 'main', status: 'idle' },
            { id: Trajectory.ThreadId.make('t'), kind: 'light', status: 'done' },
          ],
        ],
      ]),
      labels,
    });
    expect(shape(root)).toEqual({
      '': [
        // A session that was not read has no children at all, unlike an agent with no session.
        { Ada: [{ second: [{ Main: [] }, { light: [] }] }, 'first'] },
        { Bea: [] },
        { Unowned: ['orphan', 'loose'] },
      ],
    });
    expect(root.children?.at(-1)?.id).toBe(UNOWNED_GROUP_ID);
  });

  test('has no group when every session has an agent', ({ expect }) => {
    const root = buildInspectorTree({
      agents: [{ id: 'a', label: 'Ada' }],
      sessions: [{ id: '1', label: 'first', agent: 'a' }],
      threads: new Map(),
      labels,
    });
    expect(shape(root)).toEqual({ '': [{ Ada: ['first'] }] });
  });
});

/** A seeded session, folded as the panel folds it. */
const readSeeded = Effect.gen(function* () {
  const registry = AtomRegistry.make();
  const feed = yield* Database.add(Feed.make());
  const threads = yield* seedSessionThreads(feed);
  const items: readonly Obj.Unknown[] = yield* TrajectoryStore.read(feed);
  const trajectory = makeSessionTrajectory(Atom.make(items));
  return {
    ...threads,
    events: registry.get(trajectory.events),
    session: registry.get(trajectory.session),
    thread: registry.get(trajectory.thread),
    view: registry.get(trajectory.view),
  };
});

const texts = (messages: readonly Message.Message[]) =>
  messages.map((message) => Message.extractText(message)).filter((text) => text.length > 0);

const shape = (node: InspectorNode): unknown =>
  node.children ? { [node.label]: node.children.map(shape) } : node.label;
