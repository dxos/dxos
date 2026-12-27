//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { vi } from 'vitest';

import { TrajectoryStore } from '@dxos/assistant';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Database, Feed } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Message } from '@dxos/types';

import { feedTrajectory } from './feed-trajectory.ts';

const say = (text: string) =>
  Trajectory.make({ payload: { _tag: 'message', blocks: [{ _tag: 'text', text }] }, sender: { role: 'assistant' } });

const texts = (messages: readonly Message.Message[]) => messages.map((message) => Message.extractText(message));

const TestLayer = TestDatabaseLayer({ types: [Feed.Feed, Message.Message, Trajectory.Event] });

describe('feedTrajectory', () => {
  it.live('a chat opened again shows its messages at once, with what arrived while it was closed', ({ expect }) =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const broker = ServiceBroker.fromContext(Context.empty());
      const feed = yield* Database.add(Feed.make());
      yield* TrajectoryStore.append(feed, [say('one'), say('two')]);

      const close = registry.mount(feedTrajectory(feed, broker));
      yield* Effect.promise(() =>
        vi.waitFor(() => expect(texts(registry.get(feedTrajectory(feed, broker)).messages)).toEqual(['one', 'two'])),
      );
      const { messages } = registry.get(feedTrajectory(feed, broker));
      close();
      yield* TrajectoryStore.append(feed, [say('three')]);
      yield* Effect.sleep('50 millis');

      const reopened = registry.get(feedTrajectory(feed, broker)).messages;
      expect(texts(reopened)).toEqual(['one', 'two', 'three']);
      expect(reopened[0]).toBe(messages[0]);
      registry.dispose();
    }).pipe(Effect.provide(TestLayer)),
  );

  it.live('a feed stored after its chat was first shown is not left empty', ({ expect }) =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const broker = ServiceBroker.fromContext(Context.empty());
      const feed = Feed.make();
      expect(registry.get(feedTrajectory(feed, broker)).messages).toEqual([]);

      yield* Database.add(feed);
      yield* TrajectoryStore.append(feed, [say('one')]);
      registry.mount(feedTrajectory(feed, broker));
      yield* Effect.promise(() =>
        vi.waitFor(() => expect(texts(registry.get(feedTrajectory(feed, broker)).messages)).toEqual(['one'])),
      );
      registry.dispose();
    }).pipe(Effect.provide(TestLayer)),
  );
});
