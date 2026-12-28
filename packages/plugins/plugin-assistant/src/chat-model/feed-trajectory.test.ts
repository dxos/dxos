//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import * as Stream from 'effect/Stream';
import { vi } from 'vitest';

import { TrajectoryStore } from '@dxos/assistant';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Message } from '@dxos/types';

import { feedTrajectory } from './feed-trajectory.ts';
import { type TrajectoryView } from './trajectory-view.ts';

const say = (text: string) =>
  Trajectory.make({ payload: { _tag: 'message', blocks: [{ _tag: 'text', text }] }, sender: { role: 'assistant' } });

const texts = (messages: readonly Message.Message[]) => messages.map((message) => Message.extractText(message));

/** Settles with the first messages of `view` that read `expected`. */
const messagesReading = (
  registry: AtomRegistry.AtomRegistry,
  view: Atom.Atom<TrajectoryView>,
  expected: readonly string[],
) =>
  AtomRegistry.toStream(registry, view).pipe(
    Stream.map(({ messages }) => messages),
    Stream.filter((messages) => texts(messages).join() === expected.join()),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );

const TestLayer = TestDatabaseLayer({ types: [Feed.Feed, Message.Message, Trajectory.Event] });

describe('feedTrajectory', () => {
  it.live('a chat opened again shows its messages at once, with what arrived while it was closed', ({ expect }) =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const broker = ServiceBroker.fromContext(Context.empty());
      const feed = yield* Database.add(Feed.make());
      yield* TrajectoryStore.append(feed, [say('one'), say('two')]);

      const close = registry.mount(feedTrajectory(feed, broker));
      const [first] = yield* messagesReading(registry, feedTrajectory(feed, broker), ['one', 'two']);
      close();
      // The registry drops what nothing keeps in an immediate it queued before this one.
      yield* Effect.promise(() => new Promise((resolve) => setImmediate(resolve)));
      yield* TrajectoryStore.append(feed, [say('three')]);

      // A view built anew would still be empty.
      expect(registry.get(feedTrajectory(feed, broker)).messages[0]).toBe(first);
      const [reopened] = yield* messagesReading(registry, feedTrajectory(feed, broker), ['one', 'two', 'three']);
      expect(reopened).toBe(first);
      registry.dispose();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('a view is released once its time after closing is over', ({ expect }) =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const broker = ServiceBroker.fromContext(Context.empty());
      const feed = yield* Database.add(Feed.make());
      yield* TrajectoryStore.append(feed, [say('one')]);
      const close = registry.mount(feedTrajectory(feed, broker));
      yield* messagesReading(registry, feedTrajectory(feed, broker), ['one']);

      // The registry times idle atoms with the platform's timers, which Effect's test clock does not move.
      yield* Effect.acquireRelease(
        Effect.sync(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })),
        () => Effect.sync(() => vi.useRealTimers()),
      );
      close();
      yield* Effect.promise(() => new Promise((resolve) => setImmediate(resolve)));
      vi.advanceTimersByTime(4 * 60_000);
      expect(registry.getNodes().size).toBeGreaterThan(0);
      vi.advanceTimersByTime(2 * 60_000);
      yield* Effect.promise(() => new Promise((resolve) => setImmediate(resolve)));
      expect(registry.getNodes().size).toBe(0);
      registry.dispose();
    }).pipe(Effect.scoped, Effect.provide(TestLayer)),
  );

  it.live('a feed stored after its chat was first shown is not left empty', ({ expect }) =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const broker = ServiceBroker.fromContext(Context.empty());
      const feed = Feed.make();
      expect(registry.get(feedTrajectory(feed, broker)).messages).toEqual([]);

      yield* Database.add(feed);
      yield* TrajectoryStore.append(feed, [say('one')]);
      yield* messagesReading(registry, feedTrajectory(feed, broker), ['one']);
      registry.dispose();
    }).pipe(Effect.provide(TestLayer)),
  );
});
