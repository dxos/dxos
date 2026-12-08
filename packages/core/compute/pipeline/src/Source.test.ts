//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Database, DXN, Feed, Filter, Obj, Query, Ref, Type } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { TestSchema } from '@dxos/echo/testing';

import * as Pipeline from './Pipeline.ts';
import * as Source from './Source.ts';
import * as Stage from './Stage.ts';

const Inbox = Type.makeObject(DXN.make('com.example.type.inbox', '0.1.0'))(Schema.Struct({ feed: Ref.Ref(Feed.Feed) }));

describe('Source.feed', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let feed: Feed.Feed;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    const peer = await builder.createPeer({
      types: [Feed.Feed, Inbox, TestSchema.Person, TestSchema.Organization],
      assignQueuePositions: true,
    });
    db = await peer.createDatabase();
    feed = db.add(Feed.make({ name: 'people' }));
    db.add(Obj.make(Inbox, { feed: Ref.make(feed) }));
    await db.flush();
  });

  afterEach(async () => {
    await builder.close();
  });

  const append = (...names: string[]) =>
    db.appendToFeed(
      feed,
      names.map((name) => Obj.make(TestSchema.Person, { name })),
    );

  /** Runs a pipeline that collects the names it reads. */
  const run = (name = 'names', fail = false) =>
    Effect.gen(function* () {
      const names: string[] = [];
      const result = yield* Source.feed(feed, { name, filter: Filter.type(TestSchema.Person) }, (people) =>
        people.pipe(
          Stage.map('name', (person) => (fail ? Effect.fail('failed') : Effect.succeed(person.name ?? ''))),
          Pipeline.run({ sink: (name) => Effect.sync(() => void names.push(name)) }),
        ),
      );
      return { ...result, names };
    }).pipe(Effect.provide(Database.layer(db)), Effect.runPromise);

  test('a run reads only what follows its last run', async ({ expect }) => {
    await append('ada', 'ben');
    expect((await run()).names).toEqual(['ada', 'ben']);
    expect((await run()).names).toEqual([]);
    await append('chen');
    expect((await run()).names).toEqual(['chen']);
  });

  test('two pipelines over one feed keep two positions', async ({ expect }) => {
    await append('ada', 'ben');
    expect((await run('first')).names).toEqual(['ada', 'ben']);
    expect((await run('second')).names).toEqual(['ada', 'ben']);
  });

  test('a reset reads every item again', async ({ expect }) => {
    await append('ada', 'ben');
    await run();
    await Source.reset(feed, 'names').pipe(Effect.provide(Database.layer(db)), Effect.runPromise);
    expect((await run()).names).toEqual(['ada', 'ben']);
  });

  test('a reset with no name moves every pipeline back', async ({ expect }) => {
    await append('ada');
    await run('first');
    await run('second');
    await Source.reset(feed).pipe(Effect.provide(Database.layer(db)), Effect.runPromise);
    expect((await run('first')).names).toEqual(['ada']);
    expect((await run('second')).names).toEqual(['ada']);
  });

  test('a failed run leaves the position where it was', async ({ expect }) => {
    await append('ada');
    await expect(run('names', true)).rejects.toThrow();
    expect(Source.cursor(feed, 'names')).toBe(Feed.START);
    expect((await run()).names).toEqual(['ada']);
  });

  test('items the filter leaves out are passed over', async ({ expect }) => {
    await db.appendToFeed(feed, [
      Obj.make(TestSchema.Person, { name: 'ada' }),
      Obj.make(TestSchema.Organization, { name: 'Lumen Labs' }),
      Obj.make(TestSchema.Person, { name: 'ben' }),
    ]);
    const first = await run();
    expect(first.names).toEqual(['ada', 'ben']);
    expect(first.read).toBe(2);
    expect((await run()).names).toEqual([]);
  });

  test('reads the feed a reference traversal finds', async ({ expect }) => {
    await append('ada');
    let read = 0;
    const result = await Source.feed(Query.type(Inbox).reference('feed'), { name: 'by-query' }, (items) =>
      items.pipe(
        Stage.map('count', () => Effect.sync(() => void read++)),
        Pipeline.run(),
      ),
    ).pipe(Effect.provide(Database.layer(db)), Effect.runPromise);
    expect(read).toBe(1);
    expect(Source.cursor(feed, 'by-query')).toBe(result.cursor);
  });

  test('pages through a feed longer than one page', async ({ expect }) => {
    const names = Array.from({ length: 7 }, (_, index) => `person-${index}`);
    await append(...names);
    let read = 0;
    const result = await Source.feed(feed, { name: 'paged', pageSize: 3 }, (items) =>
      items.pipe(Stream.runForEach(() => Effect.sync(() => void read++))),
    ).pipe(Effect.provide(Database.layer(db)), Effect.runPromise);
    expect(read).toBe(7);
    expect(result.read).toBe(7);
  });
});
