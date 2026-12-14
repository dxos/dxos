//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Registry from 'effect/reactivity/AtomRegistry';
import * as Schema from 'effect/Schema';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Database, Feed, Filter, Obj, Query, Ref, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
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

  test('an item waiting for its position does not hide an unread item before it', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, Contact] });
    const db = await peer.createDatabase();
    const feed = db.add(Feed.make());
    await db.flush();
    const append = (name: string, position?: number) => {
      const item = Obj.make(Contact, { name });
      if (position !== undefined) {
        Obj.update(item, (item) => {
          Obj.getMeta(item).keys.push({ source: Feed.POSITION_KEY, id: String(position) });
        });
      }
      return EffectEx.runPromise(Feed.append(feed, [item]).pipe(Effect.provide(Database.layer(db))));
    };
    const registry = Registry.make();
    const head = feedHeadCursorAtom(feed);
    const unread = feedUnreadAtom(feed);
    registry.mount(head);
    registry.mount(unread);

    await append('alice', 0);
    await expect.poll(() => registry.get(head)).toBe('0');
    markFeedRead(feed, registry.get(head));
    await append('bob', 1);
    await expect.poll(() => registry.get(unread)).toBe(true);

    await append('carol');
    const items = db.query(Query.select(Filter.everything()).from(feed));
    await expect.poll(async () => (await items.run()).length).toBe(3);
    expect(registry.get(head)).toBe('1');
    expect(registry.get(unread)).toBe(true);

    // A view that first reads the feed now, with more pending items than it reads at first, still finds the unread one.
    for (let index = 0; index < 20; index++) {
      await append(`pending-${index}`);
    }
    await expect.poll(async () => (await items.run()).length).toBe(23);
    const fresh = Registry.make();
    fresh.mount(feedUnreadAtom(feed));
    await expect.poll(() => fresh.get(feedHeadCursorAtom(feed))).toBe('1');
    expect(fresh.get(feedUnreadAtom(feed))).toBe(true);
  });
});
