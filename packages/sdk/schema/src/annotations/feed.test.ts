//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test, vi } from 'vitest';

import { Database, Feed, Filter, Obj, Query, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { DXN } from '@dxos/keys';

import {
  FeedAnnotation,
  feedHeadCursorAtom,
  feedUnreadAtom,
  getFeedRef,
  isFeedOwnerSchema,
  markFeedRead,
} from './feed.ts';

/** Holds its feed under `feed`, like `Mailbox` and `Calendar`. */
class Mailbox extends Type.makeObject<Mailbox>(DXN.make('com.example.type.mailbox', '0.1.0'))(
  Schema.Struct({ feed: Ref.Ref(Feed.Feed) }).pipe(FeedAnnotation.set({ property: 'feed' })),
) {}

/** Holds its feed under a different name — the case a hardcoded `.feed` cannot serve. */
class Journal extends Type.makeObject<Journal>(DXN.make('com.example.type.journal', '0.1.0'))(
  Schema.Struct({ entries: Ref.Ref(Feed.Feed) }).pipe(FeedAnnotation.set({ property: 'entries' })),
) {}

class Contact extends Type.makeObject<Contact>(DXN.make('com.example.type.contact', '0.1.0'))(
  Schema.Struct({ name: Schema.String }),
) {}

describe('FeedAnnotation', () => {
  test('isFeedOwnerSchema discriminates annotated types', ({ expect }) => {
    expect(isFeedOwnerSchema(Mailbox)).toBe(true);
    expect(isFeedOwnerSchema(Journal)).toBe(true);
    expect(isFeedOwnerSchema(Contact)).toBe(false);
  });

  test('getFeedRef resolves the annotated property, not a hardcoded `feed`', ({ expect }) => {
    const feed = Obj.make(Feed.Feed, {});
    expect(getFeedRef(Obj.make(Mailbox, { feed: Ref.make(feed) }))?.uri).toEqual(Ref.make(feed).uri);
    expect(getFeedRef(Obj.make(Journal, { entries: Ref.make(feed) }))?.uri).toEqual(Ref.make(feed).uri);
  });

  test('getFeedRef returns undefined for an unannotated type', ({ expect }) => {
    expect(getFeedRef(Obj.make(Contact, { name: 'Alice' }))).toBeUndefined();
  });
});

describe('FeedReadAnnotation', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('a feed is unread past what a view has shown, once a view has opened it', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, Contact], assignQueuePositions: true });
    const db = await peer.createDatabase();
    const feed = db.add(Feed.make());
    await db.flush();
    const append = (name: string) =>
      EffectEx.runPromise(Feed.append(feed, [Obj.make(Contact, { name })]).pipe(Effect.provide(Database.layer(db))));
    const registry = Registry.make();
    const head = feedHeadCursorAtom(feed);
    const unread = feedUnreadAtom(feed);
    registry.mount(head);
    registry.mount(unread);
    const read = () => markFeedRead(feed, registry.get(head));

    await append('alice');
    await expect.poll(() => registry.get(head)).toBe('0');
    expect(registry.get(unread)).toBe(false);

    read();
    expect(registry.get(unread)).toBe(false);

    await append('bob');
    await expect.poll(() => registry.get(head)).toBe('1');
    expect(registry.get(unread)).toBe(true);

    read();
    await expect.poll(() => registry.get(unread)).toBe(false);
  });

  /** A space whose items wait for a position until `position` assigns one, as EDGE does. */
  const setupPending = async () => {
    const peer = await builder.createPeer({ types: [Feed.Feed, Contact] });
    const db = await peer.createDatabase();
    const { feedStore } = peer.host;
    const feedNamespace = 'data';
    const makeFeed = () => db.add(Feed.make({ indexing: { enabled: false } }));
    const append = (feed: Feed.Feed, names: readonly string[], options?: { branch?: Feed.BranchId }) =>
      EffectEx.runPromise(
        Feed.append(
          feed,
          names.map((name) => Obj.make(Contact, { name })),
          options,
        ).pipe(Effect.provide(Database.layer(db))),
      );
    /** Gives the oldest pending item of the space `position`. */
    const assign = async (position: number) => {
      const { blocks } = await peer.runInHost(
        feedStore.query({ spaceId: db.spaceId, feedNamespace, unpositionedOnly: true }),
      );
      const [block] = blocks.toSorted((left, right) => (left.insertionId ?? 0) - (right.insertionId ?? 0));
      invariant(block?.feedId, 'no pending item');
      const { feedId, actorId, sequence } = block;
      await peer.runInHost(
        feedStore.setPosition({
          spaceId: db.spaceId,
          blocks: [{ feedId, feedNamespace, actorId, sequence, position }],
        }),
      );
    };
    return { peer, db, feedStore, makeFeed, append, assign };
  };

  test('an item waiting for its position does not hide an unread item before it', async ({ expect }) => {
    const { db, makeFeed, append, assign } = await setupPending();
    const feed = makeFeed();
    await db.flush();
    const registry = Registry.make();
    const head = feedHeadCursorAtom(feed);
    const unread = feedUnreadAtom(feed);
    registry.mount(head);
    registry.mount(unread);

    await append(feed, ['alice']);
    await assign(0);
    await expect.poll(() => registry.get(head)).toBe('0');
    markFeedRead(feed, registry.get(head));
    await append(feed, ['bob']);
    await assign(1);
    await expect.poll(() => registry.get(unread)).toBe(true);

    await append(
      feed,
      Array.from({ length: 21 }, (_, index) => `pending-${index}`),
    );
    const items = db.query(Query.select(Filter.everything()).from(feed));
    await expect.poll(async () => (await items.run()).length).toBe(23);
    expect(registry.get(head)).toBe('1');
    expect(registry.get(unread)).toBe(true);

    // A view that first reads the feed now still finds the unread one behind the pending ones.
    const fresh = Registry.make();
    fresh.mount(feedUnreadAtom(feed));
    await expect.poll(() => fresh.get(feedHeadCursorAtom(feed))).toBe('1');
    expect(fresh.get(feedUnreadAtom(feed))).toBe(true);
  });

  test('a message to a feed whose items all wait for a position does not read the feed', async ({ expect }) => {
    const { db, feedStore, makeFeed, append, assign } = await setupPending();
    const feed = makeFeed();
    await append(
      feed,
      Array.from({ length: 300 }, (_, index) => `pending-${index}`),
    );
    markFeedRead(feed, Feed.START);
    await db.flush();

    let runs = 0;
    let rows = 0;
    const walk = feedStore.walk;
    vi.spyOn(feedStore, 'walk').mockImplementation((request) =>
      walk(request).pipe(
        Effect.tap((blocks) =>
          Effect.sync(() => {
            runs++;
            rows += blocks.length;
          }),
        ),
      ),
    );
    const registry = Registry.make();
    registry.mount(feedUnreadAtom(feed));
    await expect.poll(() => runs).toBeGreaterThan(0);
    await db.flush();

    [runs, rows] = [0, 0];
    await append(feed, ['message']);
    await expect.poll(() => runs).toBeGreaterThan(0);
    await db.flush({ indexes: true });
    expect(rows).toBe(0);
    expect(registry.get(feedUnreadAtom(feed))).toBe(false);

    await assign(0);
    await expect.poll(() => registry.get(feedUnreadAtom(feed))).toBe(true);
    expect(rows).toBeLessThanOrEqual(runs);
  });
});
