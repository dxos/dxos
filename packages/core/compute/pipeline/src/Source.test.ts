//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Annotation, Database, DXN, Feed, Filter, Obj, Query, Ref, Type } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { TestSchema } from '@dxos/echo/testing';

import * as Pipeline from './Pipeline.ts';
import * as Source from './Source.ts';
import * as Stage from './Stage.ts';

const Inbox = Type.makeObject(DXN.make('com.example.type.inbox', '0.1.0'))(Schema.Struct({ feed: Ref.Ref(Feed.Feed) }));

/** The fields of `@dxos/link`'s Cursor a pipeline reads and writes; `@dxos/link` depends on this package. */
const Position = Type.makeObject(DXN.make('com.example.type.position', '0.1.0'))(
  Schema.Struct({
    max: Schema.String.pipe(Schema.optional),
    lastTick: Schema.String.pipe(Schema.optional),
    lastError: Schema.String.pipe(Schema.optional),
  }),
);

describe('Source.feed', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let feed: Feed.Feed;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    const peer = await builder.createPeer({
      types: [Feed.Feed, Inbox, Position, TestSchema.Person, TestSchema.Organization],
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

  const makePosition = () => db.add(Obj.make(Position, {}));

  const provide = <A, E>(effect: Effect.Effect<A, E, Database.Service>) =>
    effect.pipe(Effect.provide(Database.layer(db)), Effect.runPromise);

  const legacyPositions = () => Annotation.get(feed, Source.CursorsAnnotation).pipe(Option.getOrUndefined);

  /** Runs a pipeline that collects the names it reads. */
  const run = ({
    position,
    name = 'names',
    fail = false,
  }: { position?: Obj.Unknown; name?: string; fail?: boolean } = {}) =>
    provide(
      Effect.gen(function* () {
        const names: string[] = [];
        const result = yield* Source.feed(
          feed,
          { name, cursor: position && Ref.make(position), filter: Filter.type(TestSchema.Person) },
          (people) =>
            people.pipe(
              Stage.map('name', (person) => (fail ? Effect.fail('failed') : Effect.succeed(person.name ?? ''))),
              Pipeline.run({ sink: (name) => Effect.sync(() => void names.push(name)) }),
            ),
        );
        return { ...result, names };
      }),
    );

  test('a run reads only what follows its last run', async ({ expect }) => {
    const position = makePosition();
    await append('ada', 'ben');
    expect((await run({ position })).names).toEqual(['ada', 'ben']);
    expect((await run({ position })).names).toEqual([]);
    await append('chen');
    expect((await run({ position })).names).toEqual(['chen']);
  });

  test('a run writes its position to max and stamps lastTick', async ({ expect }) => {
    const position = makePosition();
    await append('ada');
    const result = await run({ position });
    expect(result.cursor).not.toBe(Feed.START);
    expect(position.max).toBe(result.cursor);
    expect(Source.cursor(position)).toBe(result.cursor);
    expect(position.lastTick).toBeDefined();
    expect(position.lastError).toBeUndefined();
  });

  test('a failed run records lastError and leaves max where it was', async ({ expect }) => {
    const position = makePosition();
    await append('ada');
    await expect(run({ position, fail: true })).rejects.toThrow();
    expect(position.max).toBeUndefined();
    expect(position.lastTick).toBeUndefined();
    expect(position.lastError).toBe('failed');

    expect((await run({ position })).names).toEqual(['ada']);
    expect(position.max).toBeDefined();
    expect(position.lastError).toBeUndefined();
  });

  test('a run with no Cursor reads from the start and keeps no position', async ({ expect }) => {
    await append('ada');
    expect((await run()).names).toEqual(['ada']);
    expect((await run()).names).toEqual(['ada']);
    expect(legacyPositions()).toBeUndefined();
  });

  test('two Cursors over one feed keep two positions', async ({ expect }) => {
    const first = makePosition();
    const second = makePosition();
    await append('ada', 'ben');
    expect((await run({ position: first })).names).toEqual(['ada', 'ben']);
    expect((await run({ position: second })).names).toEqual(['ada', 'ben']);
  });

  test('a reset reads every item again and leaves other Cursors where they are', async ({ expect }) => {
    const first = makePosition();
    const second = makePosition();
    await append('ada', 'ben');
    await run({ position: first });
    await run({ position: second });
    await provide(Source.reset(first));
    expect(Source.cursor(first)).toBe(Feed.START);
    expect((await run({ position: first })).names).toEqual(['ada', 'ben']);
    expect((await run({ position: second })).names).toEqual([]);
  });

  test("a position in the feed's annotation moves into the Cursor once", async ({ expect }) => {
    await append('ada');
    // A run with no Cursor, under a name the annotation holds, keeps advancing it, as a script written before Cursors.
    Annotation.update(feed, Source.CursorsAnnotation, (cursors) => {
      cursors.names = Feed.START;
    });
    expect((await run()).names).toEqual(['ada']);
    expect(legacyPositions()?.names).not.toBe(Feed.START);

    await append('ben');
    const position = makePosition();
    expect((await run({ position })).names).toEqual(['ben']);
    expect(legacyPositions()?.names).toBeUndefined();

    // The old position does not come back over a reset.
    await provide(Source.reset(position));
    expect((await run({ position })).names).toEqual(['ada', 'ben']);
    // With the entry gone, a run with no Cursor keeps no position.
    expect((await run()).names).toEqual(['ada', 'ben']);
    expect((await run()).names).toEqual(['ada', 'ben']);
  });

  test('items the filter leaves out are passed over', async ({ expect }) => {
    const position = makePosition();
    await db.appendToFeed(feed, [
      Obj.make(TestSchema.Person, { name: 'ada' }),
      Obj.make(TestSchema.Organization, { name: 'Lumen Labs' }),
      Obj.make(TestSchema.Person, { name: 'ben' }),
    ]);
    const first = await run({ position });
    expect(first.names).toEqual(['ada', 'ben']);
    expect(first.read).toBe(2);
    expect((await run({ position })).names).toEqual([]);
  });

  test('reads the feed a reference traversal finds', async ({ expect }) => {
    const position = makePosition();
    await append('ada');
    let read = 0;
    const result = await provide(
      Source.feed(Query.type(Inbox).reference('feed'), { name: 'by-query', cursor: Ref.make(position) }, (items) =>
        items.pipe(
          Stage.map('count', () => Effect.sync(() => void read++)),
          Pipeline.run(),
        ),
      ),
    );
    expect(read).toBe(1);
    expect(Source.cursor(position)).toBe(result.cursor);
  });

  test('pages through a feed longer than one page', async ({ expect }) => {
    const names = Array.from({ length: 7 }, (_, index) => `person-${index}`);
    await append(...names);
    let read = 0;
    const result = await provide(
      Source.feed(feed, { name: 'paged', pageSize: 3 }, (items) =>
        items.pipe(Stream.runForEach(() => Effect.sync(() => void read++))),
      ),
    );
    expect(read).toBe(7);
    expect(result.read).toBe(7);
  });

  test('withRange reports how far each run moved its Cursor, failed or not', async ({ expect }) => {
    const position = makePosition();
    const ranges: Source.Range[] = [];
    /** A script run that moves the Cursor to `max`, as one that calls `Cursor.advance` does, and may then fail. */
    const script = (input: unknown, { max, fail = false }: { max?: string; fail?: boolean } = {}) =>
      provide(
        Source.withRange(
          input,
          Effect.gen(function* () {
            if (max !== undefined) {
              Obj.update(position, (position) => {
                position.max = max;
              });
            }
            if (fail) {
              return yield* Effect.fail('failed');
            }
          }),
        ).pipe(Effect.provideService(Source.Reporter, (range) => Effect.sync(() => void ranges.push(range)))),
      );
    const input = { cursor: Ref.make(position) };

    await script(input, { max: 'a' });
    await script(input, { max: 'b' });
    await expect(script(input, { fail: true })).rejects.toThrow();
    await provide(Source.reset(position));
    await script(input, { max: 'c' });
    // A run whose input binds no Cursor reports nothing.
    await script({}, { max: 'd' });

    expect(ranges).toEqual([
      { cursor: position.id, from: Feed.START, to: 'a' },
      { cursor: position.id, from: 'a', to: 'b' },
      { cursor: position.id, from: 'b', to: 'b' },
      { cursor: position.id, from: Feed.START, to: 'c' },
    ]);
  });
});
