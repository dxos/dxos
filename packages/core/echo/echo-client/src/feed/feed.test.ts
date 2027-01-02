//
// Copyright 2025 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import { pipe } from 'effect/Function';
import * as Option from 'effect/Option';
import * as Queue from 'effect/Queue';
import * as Rpc from 'effect/rpc/Rpc';
import * as Scope from 'effect/Scope';
import * as Stream from 'effect/Stream';
import { afterEach, beforeEach, describe, onTestFinished, test, vi } from 'vitest';

import { Event, Trigger, waitForCondition } from '@dxos/async';
import { Database, Entity, Feed, Scope as FeedScope, Filter, Obj, Query, Ref } from '@dxos/echo';
import { EchoFeedCodec } from '@dxos/echo-protocol';
import { TestSchema } from '@dxos/echo/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { EID, EntityId, PublicKey } from '@dxos/keys';
import { FeedProtocol, RpcClosedError, makeInProcessClient } from '@dxos/protocols';
import { DataService, FeedService, QueryService } from '@dxos/protocols/rpc';

import { getObjectCore } from '../echo-handler/index.ts';
import { EchoClientError, FeedItemWriteError } from '../errors.ts';
import { type DatabaseImpl, type DatabaseSaveState, type EchoDatabase } from '../proxy-db/index.ts';
import { EchoTestBuilder, type EchoTestPeer } from '../testing/index.ts';
import { FeedHandle } from './feed-handle.ts';

describe('Feed', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('remove items from a feed', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'removable' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      const bob = Obj.make(TestSchema.Person, { name: 'bob' });
      yield* Feed.append(feed, [alice, bob]);

      yield* Feed.remove(feed, [alice]);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('a removed item is gone from a re-query, and an updated one comes back changed', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'people' }));
      yield* Feed.append(feed, [
        Obj.make(TestSchema.Person, { name: 'alice' }),
        Obj.make(TestSchema.Person, { name: 'bob' }),
      ]);
      yield* Database.flush();

      const [alice] = yield* Feed.query(feed, Filter.type(TestSchema.Person, { name: 'alice' })).run;
      const [bob] = yield* Feed.query(feed, Filter.type(TestSchema.Person, { name: 'bob' })).run;
      Obj.update(bob, (bob) => {
        bob.name = 'robert';
      });
      yield* Feed.remove(feed, [alice]);
      yield* Database.flush();

      const names = (yield* Feed.query(feed, Filter.type(TestSchema.Person)).run).map((person) => person.name);
      expect(names).toEqual(['robert']);
    }).pipe(Effect.provide(Database.layer(db)), EffectEx.runAndForwardErrors);
  });

  test('db.remove of a feed item names Feed.remove instead of removing nothing', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const feed = db.add(Feed.make({ name: 'people' }));
    await db.appendToFeed(feed, [Obj.make(TestSchema.Person, { name: 'alice' })]);
    await db.flush();

    const [alice] = await EffectEx.runAndForwardErrors(
      Feed.query(feed, Filter.type(TestSchema.Person)).run.pipe(Effect.provide(Database.layer(db))),
    );
    expect(() => db.remove(alice)).toThrow(FeedItemWriteError);
    expect(() => db.remove(alice)).toThrow('Feed.remove(feed, [item])');
  });

  test('a feed item read by a client with no feed service refuses a change it could not store', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const feed = db.add(Feed.make({ name: 'people' }));
    await db.appendToFeed(feed, [Obj.make(TestSchema.Person, { name: 'alice' })]);
    await db.flush();

    // As a client connected to the data and query services only: the index still answers the feed query.
    await db.evictFeedHandle(feed);
    db._setFeedService(undefined);
    const [alice] = await EffectEx.runAndForwardErrors(
      Feed.query(feed, Filter.type(TestSchema.Person)).run.pipe(Effect.provide(Database.layer(db))),
    );
    expect(alice.name).toEqual('alice');
    expect(() =>
      Obj.update(alice, (alice) => {
        alice.name = 'alicia';
      }),
    ).toThrow(FeedItemWriteError);
    expect(alice.name).toEqual('alice');
  });

  // Lineage rides in item `@meta`, so it has to survive encode → append → query → dedupe.
  test('soft fork lineage round-trips through a feed', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'forkable' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      const bob = Obj.make(TestSchema.Person, { name: 'bob' });
      const carol = Obj.make(TestSchema.Person, { name: 'carol' });
      yield* Feed.append(feed, [alice, bob, carol]);

      // Continue from bob, abandoning carol.
      const dave = Obj.make(TestSchema.Person, { name: 'dave' });
      yield* Feed.append(feed, [dave], { parent: bob });

      const results = yield* Feed.query(feed, Filter.type(TestSchema.Person)).run;
      expect(results).toHaveLength(4);

      const position = (person: TestSchema.Person) =>
        Number(Obj.getKeys(person, FeedProtocol.KEY_QUEUE_POSITION).at(0)?.id);
      const inAppendOrder = [...results].sort((a, b) => position(a) - position(b));
      expect(Feed.getParent(inAppendOrder[3])).toBe(bob.id);

      const history = Feed.history(inAppendOrder);
      expect(history.items.map((person) => person.name)).toEqual(['alice', 'bob', 'dave']);
      expect(history.shallow).toBe(false);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('query feeds by kind', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      yield* Database.add(Feed.make({ name: 'notifications', kind: 'org.dxos.plugin.notifications.v1' }));
      yield* Database.add(Feed.make({ name: 'messages', kind: 'org.dxos.plugin.messages.v1' }));
      yield* Database.add(Feed.make({ name: 'other-notifications', kind: 'org.dxos.plugin.notifications.v1' }));

      yield* Database.flush();

      const notificationFeeds = yield* Database.query(
        Filter.type(Feed.Feed, { kind: 'org.dxos.plugin.notifications.v1' }),
      ).run;
      expect(notificationFeeds).toHaveLength(2);
      expect(notificationFeeds.map((feed) => feed.name).sort()).toEqual(['notifications', 'other-notifications']);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('query items in a feed', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'queryable' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      const bob = Obj.make(TestSchema.Person, { name: 'bob' });
      yield* Feed.append(feed, [alice, bob]);

      const results = yield* Feed.query(feed, Filter.type(TestSchema.Person)).run;
      expect(results).toHaveLength(2);
      expect(results.map((item: any) => item.name).sort()).toEqual(['alice', 'bob']);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('query.run returns all results', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'runnable' }));

      yield* Feed.append(feed, [
        Obj.make(TestSchema.Person, { name: 'alice' }),
        Obj.make(TestSchema.Person, { name: 'bob' }),
      ]);

      const results = yield* Feed.query(feed, Filter.type(TestSchema.Person)).run;
      expect(results.map((person) => person.name).sort()).toEqual(['alice', 'bob']);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('query.first returns the first result as an Option', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'first' }));

      const empty = yield* Feed.query(feed, Filter.type(TestSchema.Person)).first;
      expect(Option.isNone(empty)).toBe(true);

      yield* Feed.append(feed, [Obj.make(TestSchema.Person, { name: 'alice' })]);

      const first = yield* Feed.query(feed, Filter.type(TestSchema.Person)).first;
      expect(Option.isSome(first)).toBe(true);
      expect(Option.getOrThrow(first).name).toBe('alice');
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('query composes data-last with pipe', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'curried' }));

      yield* Feed.append(feed, [
        Obj.make(TestSchema.Person, { name: 'alice' }),
        Obj.make(TestSchema.Person, { name: 'bob' }),
      ]);

      const results = yield* pipe(feed, Feed.query(Filter.type(TestSchema.Person))).run;
      expect(results.map((person) => person.name).sort()).toEqual(['alice', 'bob']);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('feed objects have database returned with Obj.getDatabase', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'database-test' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      yield* Feed.append(feed, [alice]);

      const results = yield* Feed.query(feed, Filter.type(TestSchema.Person)).run;
      expect(results).toHaveLength(1);

      const feedObject = results[0];
      const objDb = Obj.getDatabase(feedObject);
      expect(objDb).toBeDefined();
      expect(objDb?.spaceId).toEqual(db.spaceId);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('getParent returns Feed object for appended items', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'parent-test' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      yield* Feed.append(feed, [alice]);

      const parent = Obj.getParent(alice);
      expect(parent).toBeDefined();
      expect(parent).toBe(feed);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('getParent returns Feed object for queried items', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'parent-query-test' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      const bob = Obj.make(TestSchema.Person, { name: 'bob' });
      yield* Feed.append(feed, [alice, bob]);

      const results = yield* Feed.query(feed, Filter.type(TestSchema.Person)).run;
      expect(results).toHaveLength(2);
      for (const item of results) {
        const parent = Obj.getParent(item);
        expect(parent).toBeDefined();
        expect(parent).toBe(feed);
      }
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('query.subscribe fires with current results when fire: true', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'subscribable' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      const bob = Obj.make(TestSchema.Person, { name: 'bob' });
      yield* Feed.append(feed, [alice, bob]);

      const queryResult = yield* Feed.query(feed, Filter.type(TestSchema.Person));
      const called = new Event();
      const calledOnce = called.waitForCount(1);
      const unsubscribe = queryResult.subscribe(() => called.emit(), { fire: true });

      // The initial event is deferred until the async index results arrive (no empty snapshot).
      yield* Effect.promise(() => calledOnce);
      expect(queryResult.results).toHaveLength(2);
      expect(queryResult.results.map((person) => person.name).sort()).toEqual(['alice', 'bob']);
      unsubscribe();
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('query.subscribe fires when items are appended', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'reactive' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      yield* Feed.append(feed, [alice]);

      const queryResult = yield* Feed.query(feed, Filter.type(TestSchema.Person));
      const called = new Event();
      const unsubscribe = queryResult.subscribe(() => called.emit());
      // The local append is in the results before the index answers with the rest of the feed.
      const calledWithBoth = called.waitForCondition(() => queryResult.results.length === 2);

      const bob = Obj.make(TestSchema.Person, { name: 'bob' });
      yield* Feed.append(feed, [bob]);

      yield* Effect.promise(() => calledWithBoth);
      expect(queryResult.results.map((person) => person.name).sort()).toEqual(['alice', 'bob']);
      unsubscribe();
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('sync flushes the feed without throwing', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'syncable' }));

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      yield* Feed.append(feed, [alice]);
      yield* Feed.sync(feed);
      yield* Feed.sync(feed, { shouldPush: false });
      yield* Feed.sync(feed, { shouldPull: false });

      const results = yield* Feed.query(feed, Filter.type(TestSchema.Person)).run;
      expect(results).toHaveLength(1);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  test('feed options are object fields that replicate to another client', async ({ expect }) => {
    const [spaceKey] = PublicKey.randomSequence();
    await using peer = await builder.createPeer({ types: [Feed.Feed] });
    await using db1 = await peer.createDatabase(spaceKey);
    const sevenDays = Duration.toMillis(Duration.days(7));

    const feed = await Effect.gen(function* () {
      const feed = yield* Database.add(Obj.make(Feed.Feed, { name: 'log' }));
      yield* Feed.setRetention(feed, { maxLength: 100, maxAge: Duration.days(7) });
      yield* Feed.setIndexing(feed, { enabled: false });
      yield* Database.flush();
      return feed;
    }).pipe(Effect.provide(Database.layer(db1)), EffectEx.runAndForwardErrors);

    expect(feed.retention).toEqual({ maxLength: 100, maxAge: sevenDays });
    expect(feed.indexing?.enabled).toBe(false);
    expect(Obj.toJSON(feed)).toMatchObject({
      retention: { maxLength: 100, maxAge: sevenDays },
      indexing: { enabled: false },
    });

    const exit = await Effect.runPromiseExit(Feed.setRetention(feed, { maxLength: 0 }));
    expect(Exit.isFailure(exit)).toBe(true);
    expect(feed.retention).toEqual({ maxLength: 100, maxAge: sevenDays });

    const rootUrl = db1.rootUrl;
    invariant(rootUrl);
    await using client2 = await peer.createClient();
    await using db2 = await peer.openDatabase(spaceKey, rootUrl, { client: client2 });
    const [replica] = await db2.query(Filter.id(feed.id)).run();
    invariant(Obj.instanceOf(Feed.Feed, replica));
    expect(replica.retention).toEqual({ maxLength: 100, maxAge: sevenDays });
    expect(replica.indexing).toEqual({ enabled: false });
  });

  describe('Live updates', () => {
    test('append retries after a failed insertIntoFeed RPC and eventually succeeds', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();

      let callCount = 0;
      const realHandlers = peer.host.feedService;
      const flakyHandlers: FeedService.Handlers = {
        ...realHandlers,
        'FeedService.insertIntoFeed': (...args: Parameters<(typeof realHandlers)['FeedService.insertIntoFeed']>) => {
          callCount++;
          return callCount === 1
            ? Effect.fail(new EchoClientError({ message: 'simulated insertIntoFeed failure' }))
            : realHandlers['FeedService.insertIntoFeed'](...args);
        },
      };
      const flakyClient = await makeFeedClient(flakyHandlers);
      db._setFeedService(flakyClient);

      const feed = db.add(Feed.make({ name: 'flaky' }));
      const john = Obj.make(TestSchema.Person, { name: 'john' });

      // append() swallows the RPC error (matching the pre-existing contract) — it must not throw —
      // but the core stays dirty for the background scheduler to retry. The retry may already have
      // run by the time this resolves (it's scheduled on the next microtask), so don't assert on
      // `callCount` until after an explicit flush forces it to settle.
      await db.appendToFeed(feed, [john]);

      await db.flush();
      expect(callCount).toBeGreaterThanOrEqual(2);

      const feedUri = Feed.getFeedUri(feed);
      if (feedUri === undefined) {
        throw new Error('Expected the feed to have a URI once added to the database.');
      }
      const results = await db.query(Query.select(Filter.everything()).from(FeedScope.feed(feedUri))).run();
      expect(results).toHaveLength(1);
      expect((results[0] as TestSchema.Person).name).toEqual('john');
    });

    // F-4.1: until the store names the branch of a fork base it would read as a root item, a retry included.
    test('a fork whose first send fails stays out of root reads through its retry', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      let failNext = false;
      const realHandlers = peer.host.feedService;
      db._setFeedService(
        await makeFeedClient({
          ...realHandlers,
          'FeedService.insertIntoFeed': (...args: Parameters<(typeof realHandlers)['FeedService.insertIntoFeed']>) => {
            if (failNext) {
              failNext = false;
              return Effect.fail(new EchoClientError({ message: 'simulated insertIntoFeed failure' }));
            }
            return realHandlers['FeedService.insertIntoFeed'](...args);
          },
        }),
      );
      const feed = db.add(Feed.make({ name: 'flaky-fork' }));
      const a1 = Obj.make(TestSchema.Person, { name: 'A1' });
      await db.appendToFeed(feed, [a1]);
      await db.flush();

      const feedUri = Feed.getFeedUri(feed)?.toString() ?? '';
      const query = db.query(Query.select(Filter.type(TestSchema.Person)).from(FeedScope.feed(feedUri)));
      const seen = new Set<string>();
      const unsubscribe = query.subscribe(() => query.results.forEach((item) => seen.add(item.name ?? '')), {
        fire: true,
      });
      const b1 = Obj.make(TestSchema.Person, { name: 'B1' });
      failNext = true;
      await expect(db.forkFeed(feed, b1, { at: a1 })).rejects.toThrow();
      expect(seen.has('B1')).toBe(false);

      await db.flush();
      expect(Feed.getBranch(b1)).toEqual(Feed.getBlockId(b1));
      const all = await db
        .query(Query.select(Filter.type(TestSchema.Person)).from(FeedScope.feed(feedUri, { branches: 'all' })))
        .run();
      expect(all.map((item) => item.name).sort()).toEqual(['A1', 'B1']);
      await expect.poll(() => query.results.map((item) => item.name)).toEqual(['A1']);
      expect(seen.has('B1')).toBe(false);
      unsubscribe();
    });

    // F-4.1: an edit of a fork base made while the fork is in flight continues its branch, never the root.
    test('an edit of a fork base during its send lands on the branch', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      let gate: Trigger | undefined;
      const realHandlers = peer.host.feedService;
      db._setFeedService(
        await makeFeedClient({
          ...realHandlers,
          'FeedService.insertIntoFeed': (...args: Parameters<(typeof realHandlers)['FeedService.insertIntoFeed']>) => {
            const held = gate;
            return held === undefined
              ? realHandlers['FeedService.insertIntoFeed'](...args)
              : Rpc.wrapMap(realHandlers['FeedService.insertIntoFeed'](...args), (insert) =>
                  Effect.promise(() => held.wait()).pipe(Effect.andThen(insert)),
                );
          },
        }),
      );
      const feed = db.add(Feed.make({ name: 'held-fork' }));
      const a1 = Obj.make(TestSchema.Person, { name: 'A1' });
      await db.appendToFeed(feed, [a1]);
      await db.flush();

      gate = new Trigger();
      const b1 = Obj.make(TestSchema.Person, { name: 'B1' });
      const forked = db.forkFeed(feed, b1, { at: a1 });
      Obj.update(b1, (b1) => {
        b1.name = 'B1 v2';
      });
      const release = gate;
      gate = undefined;
      release.wake();
      const branch = await forked;
      await db.flush();

      const feedUri = Feed.getFeedUri(feed)?.toString() ?? '';
      const read = async (branches?: ReadonlyArray<Feed.BranchId | null>) =>
        (await db.query(Query.select(Filter.type(TestSchema.Person)).from(FeedScope.feed(feedUri, { branches }))).run())
          .map((item) => item.name)
          .sort();
      expect(await read()).toEqual(['A1']);
      expect(await read([branch])).toEqual(['B1 v2']);
    });

    test('subscription deltas reposition and remove blocks without re-reading them', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();

      const pushes = Effect.runSync(Queue.unbounded<FeedService.FeedQueryResult>());
      const push = (result: Partial<FeedService.FeedQueryResult>) =>
        Queue.offerUnsafe(pushes, { objects: [], nextCursor: '', prevCursor: '', ...result });
      db._setFeedService(
        await makeFeedClient({ ...peer.host.feedService, 'FeedService.subscribeFeed': () => Stream.fromQueue(pushes) }),
      );

      const feed = db.add(Feed.make({ name: 'pushed' }));
      const feedUri = Feed.getFeedUri(feed);
      invariant(feedUri, 'Expected the feed to have a URI once added to the database.');
      const handle = db._getFeedHandleIfAvailable(feedUri);
      invariant(handle, 'Expected a feed handle.');

      const alice = Obj.make(TestSchema.Person, { name: 'alice' });
      const block = EchoFeedCodec.blockId('remote-actor', 0);
      const json = {
        ...Entity.toJSON(alice),
        '@meta': { keys: [{ source: FeedProtocol.KEY_FEED_BLOCK, id: block }] },
      };

      const stop = handle.beginPolling();
      const snapshot = handle.updated.waitForCount(1);
      push({ objects: [JSON.stringify(json)] });
      await snapshot;
      const received = handle.getCachedObjectById<TestSchema.Person>(EntityId.make(alice.id));
      invariant(received, 'Expected the pushed object to be held.');
      expect(received.name).toEqual('alice');

      const repositioned = new Trigger();
      const unsubscribe = Obj.subscribe(received, () => repositioned.wake());
      push({ delta: true, positions: [{ block, position: 3 }] });
      await repositioned.wait();
      expect(Feed.getPosition(received)).toEqual(3);
      unsubscribe();

      const removed = handle.updated.waitForCount(1);
      push({ delta: true, removed: [block] });
      await removed;
      expect(handle.toJSON().objects).toEqual(0);
      stop();
    });

    test('append stops retrying once the rpc endpoint is closed', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();

      let callCount = 0;
      const closedHandlers: FeedService.Handlers = {
        ...peer.host.feedService,
        'FeedService.insertIntoFeed': () => {
          callCount++;
          return Effect.fail(new RpcClosedError());
        },
      };
      db._setFeedService(await makeFeedClient(closedHandlers));

      const feed = db.add(Feed.make({ name: 'closed' }));
      const feedUri = Feed.getFeedUri(feed);
      invariant(feedUri, 'Expected the feed to have a URI once added to the database.');
      const handle = db._getFeedHandleIfAvailable(feedUri);
      invariant(handle, 'Expected a feed handle.');

      db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });

      // A closed endpoint abandons the append (and any retry) synchronously in the same failure
      // that records `error` — wait for that state rather than a fixed delay, since callCount can
      // never advance past it once set.
      await waitForCondition({ condition: () => handle.error !== null, timeout: 2_500 });
      expect(callCount).toBe(1);

      // The handle can never send again, so a later append must say so rather than resolve over a
      // write that was dropped.
      await expect(db.appendToFeed(feed, [Obj.make(TestSchema.Person, { name: 'jane' })])).rejects.toThrow(
        RpcClosedError,
      );
      expect(callCount).toBe(1);
    });

    test('append rejects once the rpc endpoint closes, and dispose counts only the writes it lost', async ({
      expect,
    }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();

      let insertCalls = 0;
      const closingHandlers: FeedService.Handlers = {
        ...peer.host.feedService,
        'FeedService.insertIntoFeed': (...args) =>
          insertCalls++ === 0
            ? peer.host.feedService['FeedService.insertIntoFeed'](...args)
            : Effect.fail(new RpcClosedError()),
      };
      db._setFeedService(await makeFeedClient(closingHandlers));

      const feed = db.add(Feed.make({ name: 'closing' }));
      // 16 objects span two 15-object append chunks: the first commits, the second meets the closed endpoint.
      const people = Array.from({ length: 16 }, (_, i) => Obj.make(TestSchema.Person, { name: `person-${i}` }));
      await expect(db.appendToFeed(feed, people)).rejects.toThrow(RpcClosedError);
      // Refused up front, since the handle can never send again.
      await expect(db.appendToFeed(feed, [Obj.make(TestSchema.Person, { name: 'jane' })])).rejects.toThrow(
        RpcClosedError,
      );

      // The lost chunk's one object and the refused append; the committed chunk is not counted.
      await expect(db.evictFeedHandle(feed)).rejects.toThrow('disposed with 2 unsent writes');
    });

    test('flush throws when writes made before the feed service disconnects cannot be sent', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();

      let connected = true;
      const handlers: FeedService.Handlers = {
        ...peer.host.feedService,
        'FeedService.insertIntoFeed': (...args) =>
          connected ? peer.host.feedService['FeedService.insertIntoFeed'](...args) : Effect.fail(new RpcClosedError()),
      };
      db._setFeedService(await makeFeedClient(handlers));
      const feed = db.add(Feed.make({ name: 'disconnecting' }));
      await db.flush();

      db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
      connected = false;
      await expect(db.flush()).rejects.toThrow(RpcClosedError);
    });

    test('flush throws while an append keeps failing', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      db._setFeedService(await makeFeedClient(refusingHandlers(peer.host.feedService, 'alice')));

      const feed = db.add(Feed.make({ name: 'refusing' }));
      db.add(Obj.make(TestSchema.Person, { name: 'alice' }), { to: feed });
      await expect(db.flush()).rejects.toThrow('alice refused');
    });

    test('an append the feed service has not taken is an unsaved change', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      db._setFeedService(await makeFeedClient(refusingHandlers(peer.host.feedService, 'alice')));

      const feed = db.add(Feed.make({ name: 'refusing' }));
      db.add(Obj.make(TestSchema.Person, { name: 'alice' }), { to: feed });
      // The flush hands every document change to the host, so what is left unsaved is the append.
      await expect(db.flush()).rejects.toThrow('alice refused');
      expect(db.hasUnsavedChanges()).toBe(true);
    });

    test('flushes and new writes do not resend ahead of the backoff while an append keeps failing', async ({
      expect,
    }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();

      let inserts = 0;
      const storageFailure = new EchoClientError({
        message: 'Failed to execute statement',
        cause: new RangeError('Bad value'),
      });
      db._setFeedService(
        await makeFeedClient({
          ...peer.host.feedService,
          'FeedService.insertIntoFeed': () => {
            inserts++;
            return Effect.fail(storageFailure);
          },
        }),
      );

      const feed = db.add(Feed.make({ name: 'failing' }));
      db.add(Obj.make(TestSchema.Person, { name: 'alice' }), { to: feed });

      // Mirrors a save tracker that flushes on every save-state change and writes in between.
      const flushErrors: unknown[] = [];
      for (let flush = 0; flush < 2; flush++) {
        db.add(Obj.make(TestSchema.Person, { name: `person-${flush}` }), { to: feed });
        flushErrors.push(
          await db.flush().then(
            () => undefined,
            (error: unknown) => error,
          ),
        );
      }

      // The first send, then one scheduled retry per flush: 1s and 2s into the backoff.
      expect(inserts).toBeLessThanOrEqual(3);
      expect(flushErrors.map((error) => error instanceof Error && error.message)).toEqual([
        'Failed to execute statement',
        'Failed to execute statement',
      ]);
    });

    test('a failed append does not retry an object deleted while it was in flight', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      const feed = db.add(Feed.make({ name: 'deleted' }));
      await db.flush();

      let inserts = 0;
      const sent = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const realHandlers = peer.host.feedService;
      db._setFeedService(
        await makeFeedClient({
          ...realHandlers,
          'FeedService.deleteFromFeed': (...args) => realHandlers['FeedService.deleteFromFeed'](...args),
          'FeedService.insertIntoFeed': (...args) => {
            inserts++;
            if (inserts > 1) {
              return realHandlers['FeedService.insertIntoFeed'](...args);
            }
            sent.resolve();
            return Effect.promise(() => release.promise).pipe(
              Effect.andThen(Effect.fail(new EchoClientError({ message: 'john refused' }))),
            );
          },
        }),
      );

      const john = db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
      await sent.promise;
      const feedUri = Feed.getFeedUri(feed);
      invariant(feedUri);
      // Settles only after the append it follows.
      const removal = db._tryGetFeedHandle(feedUri)?.delete([john.id]);
      release.resolve();
      await removal;

      await db.flush();
      expect(inserts).toEqual(1);
    });

    test('a successful append leaves the error of a failed append that awaits its retry', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      db._setFeedService(await makeFeedClient(refusingHandlers(peer.host.feedService, 'alice')));

      const feed = db.add(Feed.make({ name: 'refusing' }));
      await db.appendToFeed(feed, [Obj.make(TestSchema.Person, { name: 'alice' })]);
      await db.appendToFeed(feed, [Obj.make(TestSchema.Person, { name: 'bob' })]);

      const feedUri = Feed.getFeedUri(feed);
      invariant(feedUri);
      expect(db._tryGetFeedHandle(feedUri)?.error?.message).toEqual('alice refused');
    });

    describe('feed service replaced', () => {
      const setupSwap = async (handlers: (real: FeedService.Handlers) => Partial<FeedService.Handlers>) => {
        const peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
        onTestFinished(() => peer.close().then(() => undefined));
        const db = await peer.createDatabase();
        const feed = db.add(Feed.make({ name: 'swapped' }));
        await db.flush();
        const real = peer.host.feedService;
        db._updateServices(
          await makeServiceClients(peer, {
            'FeedService.queryFeed': (...args) => real['FeedService.queryFeed'](...args),
            'FeedService.subscribeFeed': (...args) => real['FeedService.subscribeFeed'](...args),
            'FeedService.insertIntoFeed': (...args) => real['FeedService.insertIntoFeed'](...args),
            'FeedService.deleteFromFeed': (...args) => real['FeedService.deleteFromFeed'](...args),
            'FeedService.syncFeed': (...args) => real['FeedService.syncFeed'](...args),
            'FeedService.getSyncState': (...args) => real['FeedService.getSyncState'](...args),
            'FeedService.subscribeSyncState': (...args) => real['FeedService.subscribeSyncState'](...args),
            ...handlers(real),
          }),
        );
        const feedUri = Feed.getFeedUri(feed);
        const feedId = feedUri && EID.getEntityId(feedUri);
        invariant(feedId);
        return {
          db,
          feed,
          replace: async () => db._updateServices(await makeServiceClients(peer, real)),
          // Read from the store, so an object only this client holds does not count.
          stored: async () => {
            const client = await makeFeedClient(real);
            const { objects } = await EffectEx.runPromise(
              client['FeedService.queryFeed']({
                query: { feedNamespace: 'data', spaceId: db.spaceId, feedIds: [feedId] },
              }),
            );
            return (objects ?? []).map((json) => JSON.parse(json));
          },
        };
      };

      test('a write the closed endpoint refused is stored by the replacement', async ({ expect }) => {
        const { db, feed, replace, stored } = await setupSwap(() => ({
          'FeedService.insertIntoFeed': () => Effect.fail(new RpcClosedError()),
        }));
        db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
        await expect(db.flush()).rejects.toThrow();
        expect(db.hasUnsavedChanges()).toBe(true);

        await replace();
        await db.flush();
        expect((await stored()).map(({ name }) => name)).toEqual(['john']);
        expect(db.hasUnsavedChanges()).toBe(false);
      });

      test(
        'a write the old service never answers does not hold the flush after the swap',
        { timeout: 5_000 },
        async ({ expect }) => {
          const sent = Promise.withResolvers<void>();
          const { db, feed, replace, stored } = await setupSwap(() => ({
            'FeedService.insertIntoFeed': () => {
              sent.resolve();
              return Effect.never;
            },
          }));
          db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
          await sent.promise;

          await replace();
          await db.flush();
          expect((await stored()).map(({ name }) => name)).toEqual(['john']);
        },
      );

      test(
        'a write the old service stored but never acknowledged is read once',
        { timeout: 5_000 },
        async ({ expect }) => {
          const committed = Promise.withResolvers<void>();
          const { db, feed, replace } = await setupSwap((real) => ({
            'FeedService.insertIntoFeed': (...args) =>
              Rpc.wrapMap(real['FeedService.insertIntoFeed'](...args), (insert) =>
                insert.pipe(
                  Effect.tap(() => Effect.sync(() => committed.resolve())),
                  Effect.andThen(Effect.never),
                ),
              ),
          }));
          db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
          await committed.promise;

          await replace();
          await db.flush();
          const people = await db.query(Query.select(Filter.type(TestSchema.Person)).from(feed)).run();
          expect(people.map(({ name }) => name)).toEqual(['john']);
        },
      );

      test('an object held across the swap still saves its edits', async ({ expect }) => {
        const { db, feed, replace, stored } = await setupSwap(() => ({}));
        const john = db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
        await db.flush();

        await replace();
        Obj.update(john, (john) => {
          john.name = 'johnny';
        });
        await db.flush();
        expect((await stored()).at(-1).name).toEqual('johnny');
      });

      test('writes keep their order across the swap', { timeout: 5_000 }, async ({ expect }) => {
        const sent = Promise.withResolvers<void>();
        const { db, feed, replace, stored } = await setupSwap(() => ({
          'FeedService.insertIntoFeed': () => {
            sent.resolve();
            return Effect.never;
          },
        }));
        const john = db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
        await sent.promise;
        Obj.update(john, (john) => {
          john.name = 'john v2';
        });
        await replace();
        Obj.update(john, (john) => {
          john.name = 'john v3';
        });
        await db.flush();
        expect((await stored()).at(-1).name).toEqual('john v3');
      });

      test(
        'an append awaited across the swap resolves once the replacement stored it',
        { timeout: 5_000 },
        async ({ expect }) => {
          const sent = Promise.withResolvers<void>();
          const { db, feed, replace, stored } = await setupSwap(() => ({
            'FeedService.insertIntoFeed': () => {
              sent.resolve();
              return Effect.never;
            },
          }));
          const append = db.appendToFeed(feed, [Obj.make(TestSchema.Person, { name: 'john' })]);
          await sent.promise;
          await replace();
          await append;
          expect((await stored()).map(({ name }) => name)).toEqual(['john']);
        },
      );

      test(
        'a fork awaited across the swap gives the branch the replacement stored',
        { timeout: 5_000 },
        async ({ expect }) => {
          const sent = Promise.withResolvers<void>();
          let held = false;
          const { db, feed, replace } = await setupSwap((real) => ({
            'FeedService.insertIntoFeed': (...args) => {
              if (!held) {
                return real['FeedService.insertIntoFeed'](...args);
              }
              sent.resolve();
              return Effect.never;
            },
          }));
          const root = Obj.make(TestSchema.Person, { name: 'root' });
          await db.appendToFeed(feed, [root]);
          held = true;
          const base = Obj.make(TestSchema.Person, { name: 'base' });
          const fork = db.forkFeed(feed, base, { at: root });
          await sent.promise;
          await replace();
          const branch = await fork;
          expect(Feed.getBranch(base)).toEqual(branch);
        },
      );

      test(
        'a fork the old service stored but never acknowledged reads as one item',
        { timeout: 5_000 },
        async ({ expect }) => {
          const committed = Promise.withResolvers<void>();
          let held = false;
          const { db, feed, replace } = await setupSwap((real) => ({
            'FeedService.insertIntoFeed': (...args) =>
              held
                ? Rpc.wrapMap(real['FeedService.insertIntoFeed'](...args), (insert) =>
                    insert.pipe(
                      Effect.tap(() => Effect.sync(() => committed.resolve())),
                      Effect.andThen(Effect.never),
                    ),
                  )
                : real['FeedService.insertIntoFeed'](...args),
          }));
          const root = Obj.make(TestSchema.Person, { name: 'root' });
          await db.appendToFeed(feed, [root]);
          held = true;
          const fork = db.forkFeed(feed, Obj.make(TestSchema.Person, { name: 'base' }), { at: root });
          await committed.promise;
          await replace();
          const branch = await fork;
          await db.flush();

          const feedUri = Feed.getFeedUri(feed);
          invariant(feedUri);
          const people = await db
            .query(Query.select(Filter.type(TestSchema.Person)).from(FeedScope.feed(feedUri, { branches: [branch] })))
            .run();
          expect(people.map(({ name }) => name)).toEqual(['base']);
        },
      );

      test('an object added again while its delete was unanswered is kept', { timeout: 5_000 }, async ({ expect }) => {
        const { db, feed, replace, stored } = await setupSwap(() => ({
          'FeedService.deleteFromFeed': () => Effect.never,
        }));
        const john = db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
        await db.flush();
        const removal = db.removeFeedItemsByIds(feed, [john.id]);
        await replace();
        db.add(Obj.make(TestSchema.Person, { id: john.id, name: 'john again' }), { to: feed });
        await removal;
        await db.flush();
        expect((await stored()).at(-1).name).toEqual('john again');
      });

      test(
        'a delete the old service never took is applied by the replacement',
        { timeout: 5_000 },
        async ({ expect }) => {
          const { db, feed, replace } = await setupSwap(() => ({
            'FeedService.deleteFromFeed': () => Effect.fail(new RpcClosedError()),
          }));
          const john = db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
          await db.flush();
          await db.removeFeedItemsByIds(feed, [john.id]);

          await replace();
          await db.flush();
          const people = await db.query(Query.select(Filter.type(TestSchema.Person)).from(feed)).run();
          expect(people).toEqual([]);
        },
      );
    });

    describe('feed deletes', () => {
      const setupFeed = async (handlers: (real: FeedService.Handlers) => Partial<FeedService.Handlers>) => {
        const peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
        onTestFinished(() => peer.close().then(() => undefined));
        const db = await peer.createDatabase();
        const feed = db.add(Feed.make({ name: 'people' }));
        const john = db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
        await db.flush();
        const real = peer.host.feedService;
        db._updateServices(
          await makeServiceClients(peer, {
            'FeedService.queryFeed': (...args) => real['FeedService.queryFeed'](...args),
            'FeedService.subscribeFeed': (...args) => real['FeedService.subscribeFeed'](...args),
            'FeedService.insertIntoFeed': (...args) => real['FeedService.insertIntoFeed'](...args),
            'FeedService.deleteFromFeed': (...args) => real['FeedService.deleteFromFeed'](...args),
            'FeedService.syncFeed': (...args) => real['FeedService.syncFeed'](...args),
            'FeedService.getSyncState': (...args) => real['FeedService.getSyncState'](...args),
            'FeedService.subscribeSyncState': (...args) => real['FeedService.subscribeSyncState'](...args),
            ...handlers(real),
          }),
        );
        const names = async () => {
          await db.evictFeedHandle(feed);
          const people = await db.query(Query.select(Filter.type(TestSchema.Person)).from(feed)).run();
          return people.map(({ name }) => name);
        };
        return { db, feed, john, names };
      };

      test('a failed delete stays unsaved and is sent again', { timeout: 10_000 }, async ({ expect }) => {
        let failures = 1;
        const { db, feed, john, names } = await setupFeed((real) => ({
          'FeedService.deleteFromFeed': (...args) =>
            failures-- > 0
              ? Effect.fail(new EchoClientError({ message: 'delete timed out' }))
              : real['FeedService.deleteFromFeed'](...args),
        }));
        await db.removeFeedItemsByIds(feed, [john.id]);
        expect(db.hasUnsavedChanges()).toBe(true);
        await db.flush();
        expect(db.hasUnsavedChanges()).toBe(false);
        expect(await names()).toEqual([]);
      });

      test('an object added again after its delete failed is kept', { timeout: 10_000 }, async ({ expect }) => {
        let failures = 1;
        const { db, feed, john, names } = await setupFeed((real) => ({
          'FeedService.deleteFromFeed': (...args) =>
            failures-- > 0
              ? Effect.fail(new EchoClientError({ message: 'delete timed out' }))
              : real['FeedService.deleteFromFeed'](...args),
        }));
        await db.removeFeedItemsByIds(feed, [john.id]);
        db.add(Obj.make(TestSchema.Person, { id: john.id, name: 'john again' }), { to: feed });
        await db.flush();
        expect(db.hasUnsavedChanges()).toBe(false);
        expect(await names()).toEqual(['john again']);
      });

      test('a delete is stored after the append it follows', { timeout: 5_000 }, async ({ expect }) => {
        const release = Promise.withResolvers<void>();
        const sent = Promise.withResolvers<void>();
        const { db, feed, john, names } = await setupFeed((real) => ({
          'FeedService.insertIntoFeed': (...args) =>
            Rpc.wrapMap(real['FeedService.insertIntoFeed'](...args), (insert) =>
              Effect.sync(() => sent.resolve()).pipe(
                Effect.andThen(Effect.promise(() => release.promise)),
                Effect.andThen(insert),
              ),
            ),
        }));
        Obj.update(john, (john) => {
          john.name = 'john v2';
        });
        await sent.promise;
        const removal = db.removeFeedItemsByIds(feed, [john.id]);
        // Lets a delete that does not wait reach the store ahead of the append.
        await new Promise((resolve) => setTimeout(resolve, 50));
        release.resolve();
        await removal;
        await db.flush();
        expect(await names()).toEqual([]);
      });

      test('an object with several unsettled writes counts once', { timeout: 5_000 }, async ({ expect }) => {
        const release = Promise.withResolvers<void>();
        const { db, feed, john } = await setupFeed((real) => ({
          'FeedService.deleteFromFeed': (...args) =>
            Rpc.wrapMap(real['FeedService.deleteFromFeed'](...args), (remove) =>
              Effect.promise(() => release.promise).pipe(Effect.andThen(remove)),
            ),
        }));
        const counts: number[] = [];
        db.saveStateChanged.on(({ pendingFeedObjects }) => {
          counts.push(pendingFeedObjects);
        });
        const removals = [db.removeFeedItemsByIds(feed, [john.id]), db.removeFeedItemsByIds(feed, [john.id])];
        db.add(Obj.make(TestSchema.Person, { id: john.id, name: 'john again' }), { to: feed });
        release.resolve();
        await Promise.all(removals);
        await db.flush();
        expect(Math.max(...counts)).toBe(1);
        expect(counts.at(-1)).toBe(0);
      });

      test('feed writes are part of the save state', { timeout: 10_000 }, async ({ expect }) => {
        const release = Promise.withResolvers<void>();
        const { db, feed, john } = await setupFeed((real) => ({
          'FeedService.insertIntoFeed': (...args) =>
            Rpc.wrapMap(real['FeedService.insertIntoFeed'](...args), (insert) =>
              Effect.promise(() => release.promise).pipe(Effect.andThen(insert)),
            ),
          'FeedService.deleteFromFeed': () => Effect.fail(new EchoClientError({ message: 'delete refused' })),
        }));
        const states: DatabaseSaveState[] = [];
        db.saveStateChanged.on((state) => {
          states.push(state);
        });
        db.add(Obj.make(TestSchema.Person, { name: 'jane' }), { to: feed });
        expect(states.at(-1)).toMatchObject({ unsavedDocuments: [], pendingFeedObjects: 1, failing: false });
        release.resolve();
        await db.flush();
        expect(states.at(-1)).toMatchObject({ pendingFeedObjects: 0, failing: false });

        await db.removeFeedItemsByIds(feed, [john.id]);
        expect(states.at(-1)).toMatchObject({ pendingFeedObjects: 1, failing: true });
      });
    });

    test('a write made while an append notifies is stored after that append', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      const feed = db.add(Feed.make({ name: 'people' }));
      const john = Obj.make(TestSchema.Person, { name: 'john' });

      // A live feed query hears the append inside it, and its subscriber answers with a second write.
      const query = db.query(Query.select(Filter.type(TestSchema.Person)).from(feed));
      onTestFinished(
        query.subscribe(() => {
          if (query.results.some((person) => person.id === john.id) && john.name === 'john') {
            Obj.update(john, (john) => {
              john.name = 'john v2';
            });
            void db.appendToFeed(feed, [john]);
          }
        }),
      );
      await db.appendToFeed(feed, [john]);
      await db.flush();
      await db.evictFeedHandle(feed);

      const feedUri = Feed.getFeedUri(feed);
      invariant(feedUri, 'Expected the feed to have a URI once added to the database.');
      const results = await db.query(Query.select(Filter.everything()).from(FeedScope.feed(feedUri))).run();
      expect(results.map((person) => (person as TestSchema.Person).name)).toEqual(['john v2']);
    });

    test('disposing the feed handle flushes a same-tick update instead of dropping it', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();

      const feed = db.add(Feed.make({ name: 'people' }));
      const john = db.add(Obj.make(TestSchema.Person, { name: 'john' }), { to: feed });
      await db.flush();

      // Mutate and immediately tear the handle down, with no intervening flush: the append is only
      // queued for the background scheduler, so disposal has to drain it first.
      Obj.update(john, (john) => {
        john.name = 'john v2';
      });
      await db.evictFeedHandle(feed);

      const feedUri = Feed.getFeedUri(feed);
      if (feedUri === undefined) {
        throw new Error('Expected the feed to have a URI once added to the database.');
      }
      const results = await db.query(Query.select(Filter.everything()).from(FeedScope.feed(feedUri))).run();
      expect(results).toHaveLength(1);
      expect((results[0] as TestSchema.Person).name).toEqual('john v2');
    });
  });

  test('Ref.make on a feed item stores a Queue DXN and does not leak into space.db', async ({ expect }) => {
    await using peer = await builder.createPeer({
      types: [Feed.Feed, TestSchema.Person, TestSchema.Container],
    });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'posts' }));

      const post = Obj.make(TestSchema.Person, { name: 'alice' });
      yield* Feed.append(feed, [post]);

      // Re-query to obtain a queue-decoded proxy (cross-db ref resolution path).
      const items = yield* Feed.query(feed, Filter.type(TestSchema.Person)).run;
      expect(items).toHaveLength(1);
      const queuePost = items[0];

      // Reference the queue item from a container that lives in space.db.
      const container = yield* Database.add(Obj.make(TestSchema.Container, {}));
      Obj.update(container, (container) => {
        const mutable = container as Obj.Mutable<typeof container>;
        mutable.objects = [Ref.make(queuePost)];
      });
      yield* Database.flush();

      // The stored ref must be a queue EID — not a synthesized ECHO URI.
      const ref = container.objects![0];
      expect(EID.isEID(ref.uri)).toBe(true);
      expect(EID.getEntityId(EID.parse(ref.uri))).toBe((queuePost as any).id);

      // The queue item must NOT have been added to space.db.
      const dbResults = yield* Database.query(Filter.type(TestSchema.Person)).run;
      expect(dbResults).toHaveLength(0);

      // The ref must still resolve to the queue item.
      const resolved = yield* Effect.promise(() => ref.load());
      expect((resolved as any).name).toBe('alice');
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);
  });

  // Regression: a reference to a deleted object fell through to the feed fallback, which downloads every
  // feed in the space whole to look for it. On EDGE a large mailbox feed failed that download at the
  // 32 MiB RPC cap on every sync run.
  test('ref.load of a deleted database object reads no feed', async ({ expect }) => {
    const [spaceKey] = PublicKey.randomSequence();
    await using peer = await builder.createPeer({
      types: [Feed.Feed, TestSchema.Person, TestSchema.Container],
    });
    await using db1 = await peer.createDatabase(spaceKey);

    let containerId = '';
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'mail' }));
      yield* Feed.append(feed, [Obj.make(TestSchema.Person, { name: 'in the feed' })]);
      const deleted = yield* Database.add(Obj.make(TestSchema.Person, { name: 'deleted' }));
      const container = yield* Database.add(Obj.make(TestSchema.Container, { objects: [Ref.make(deleted)] }));
      containerId = container.id;
      yield* Database.flush({ indexes: true });
      yield* Database.remove(deleted);
      yield* Database.flush({ indexes: true });
    }).pipe(Effect.provide(Database.layer(db1)), EffectEx.runAndForwardErrors);

    // Fresh client: nothing resolves from a warm cache.
    const rootUrl = db1.rootUrl;
    invariant(rootUrl);
    await using client2 = await peer.createClient();
    await using db2 = await peer.openDatabase(spaceKey, rootUrl, { client: client2 });
    const [container] = await db2.query(Filter.id(containerId)).run();
    const ref = container.objects?.[0];
    invariant(ref);

    const fetchFeed = vi.spyOn(FeedHandle.prototype, 'fetchObjectsJSON');
    onTestFinished(() => fetchFeed.mockRestore());
    expect(await ref.tryLoad()).toBeUndefined();
    expect(fetchFeed).not.toHaveBeenCalled();
  });

  describe('loading a reference held by a feed item', () => {
    /** Writes with one client, then reads the feed's only item with a fresh one, so its references use the resolver. */
    const readReference = async (
      write: (db: EchoDatabase, feed: Feed.Feed) => Promise<Ref.Ref<Obj.Unknown>>,
    ): Promise<{ db: DatabaseImpl; ref: Ref.Ref<Obj.Unknown> }> => {
      const [spaceKey] = PublicKey.randomSequence();
      const peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person, TestSchema.Container] });
      const db = await peer.createDatabase(spaceKey);
      const feed = db.add(Feed.make({ name: 'chat' }));
      const target = await write(db, feed);
      await Feed.append(feed, [Obj.make(TestSchema.Container, { objects: [target] })]).pipe(
        Effect.provide(Database.layer(db)),
        EffectEx.runAndForwardErrors,
      );
      await db.flush({ indexes: true });

      const rootUrl = db.rootUrl;
      invariant(rootUrl);
      const client = await peer.createClient();
      const reader = await peer.openDatabase(spaceKey, rootUrl, { client });
      const [readerFeed] = await reader.query(Filter.type(Feed.Feed)).run();
      const [item] = await Feed.query(readerFeed, Filter.type(TestSchema.Container)).run.pipe(
        Effect.provide(Database.layer(reader)),
        EffectEx.runAndForwardErrors,
      );
      const ref = item.objects?.[0];
      invariant(ref);
      return { db: reader, ref };
    };

    // Regression: the resolver searched the item's feed, then every feed of the space, before the objects already
    // loaded. A chat loads each object it binds on every update, so an agent at work read its whole chat repeatedly.
    test('reads no feed when the database object is already loaded', async ({ expect }) => {
      const { db, ref } = await readReference(async (db) =>
        Ref.make(db.add(Obj.make(TestSchema.Person, { name: 'alice' }))),
      );
      const [person] = await db.query(Filter.type(TestSchema.Person)).run();

      const fetchFeed = vi.spyOn(FeedHandle.prototype, 'fetchObjectsJSON');
      const query = vi.spyOn(db, 'query');
      onTestFinished(() => {
        fetchFeed.mockRestore();
        query.mockRestore();
      });
      expect(await ref.load()).toBe(person);
      expect(ref.target).toBe(person);
      expect(fetchFeed).not.toHaveBeenCalled();
      expect(query).not.toHaveBeenCalled();
    });

    test('hides a deleted object that is loaded, unless deleted ones are included', async ({ expect }) => {
      const { db, ref } = await readReference(async (db) =>
        Ref.make(db.add(Obj.make(TestSchema.Person, { name: 'alice' }))),
      );
      const [person] = await db.query(Filter.type(TestSchema.Person)).run();
      db.remove(person);

      expect(ref.target).toBeUndefined();
      expect(await ref.tryLoad()).toBeUndefined();
      expect(await ref.load({ deleted: 'include' })).toBe(person);
    });

    test('follows a loaded object that was merged into another', async ({ expect }) => {
      const { db, ref } = await readReference(async (db) => {
        // Ids are minted in creation order, and a redirect must point at a smaller id.
        db.add(Obj.make(TestSchema.Person, { name: 'winner' }));
        return Ref.make(db.add(Obj.make(TestSchema.Person, { name: 'loser' })));
      });
      const people = await db.query(Filter.type(TestSchema.Person)).run();
      const winner = people.find(({ name }) => name === 'winner');
      const loser = people.find(({ name }) => name === 'loser');
      invariant(winner && loser);
      getObjectCore(loser).setMergedInto(winner.id, []);
      db.remove(loser);

      expect(ref.target).toBe(winner);
      expect(await ref.load()).toBe(winner);
      expect(await ref.load({ deleted: 'include' })).toBe(winner);
    });

    test('waits for the parent of a loaded object that is not loaded itself', async ({ expect }) => {
      const { db, ref } = await readReference(async (db) => {
        const parent = db.add(Obj.make(TestSchema.Person, { name: 'parent' }));
        return Ref.make(db.add(Obj.make(TestSchema.Person, { [Obj.Parent]: parent, name: 'child' })));
      });
      const childId = EID.getEntityId(EID.parse(ref.uri));
      invariant(childId);
      const childLoaded = db._entityManager._updateEvent.waitForCondition(
        () => db.getObjectCoreById(childId, { load: false }) !== undefined,
      );
      db.getObjectCoreById(childId);
      await childLoaded;
      const core = db.getObjectCoreById(childId);
      const parentUri = core?.getStrongDependencies().find((uri) => EID.isEID(uri));
      const parentId = parentUri && EID.getEntityId(EID.parse(parentUri));
      invariant(core && parentId);
      expect(db.getObjectCoreById(parentId, { load: false })).toBeUndefined();

      expect(await ref.load()).toMatchObject({ name: 'child' });
      expect(db.getObjectCoreById(parentId, { load: false })).toBeDefined();
      expect(db.areStrongDepsSatisfied(core)).toBe(true);
    });

    describe('when the feed holds an item with the id of a database object', () => {
      const writeBoth = async (db: EchoDatabase, feed: Feed.Feed) => {
        const person = db.add(Obj.make(TestSchema.Person, { name: 'in the database' }));
        const copy = await Obj.fromJSON({ ...Obj.toJSON(person), name: 'in the feed' });
        await Feed.append(feed, [copy]).pipe(Effect.provide(Database.layer(db)), EffectEx.runAndForwardErrors);
        return Ref.make(person);
      };

      const readItem = async (db: DatabaseImpl) => {
        const [feed] = await db.query(Filter.type(Feed.Feed)).run();
        const [item] = await Feed.query(feed, Filter.type(TestSchema.Person)).run.pipe(
          Effect.provide(Database.layer(db)),
          EffectEx.runAndForwardErrors,
        );
        invariant(item.name === 'in the feed');
      };

      test('the database object wins when neither is loaded', async ({ expect }) => {
        const { db, ref } = await readReference(writeBoth);
        const id = EID.getEntityId(EID.parse(ref.uri));
        invariant(id);
        expect(db.getObjectCoreById(id, { load: false })).toBeUndefined();

        expect(await ref.load()).toMatchObject({ name: 'in the database' });
      });

      test('the database object wins when only the item was read', async ({ expect }) => {
        const { db, ref } = await readReference(writeBoth);
        await readItem(db);

        const loaded = await ref.load();
        expect(loaded).toMatchObject({ name: 'in the database' });
        expect(ref.target).toBe(loaded);
      });

      test('the database object wins when both are loaded', async ({ expect }) => {
        const { db, ref } = await readReference(writeBoth);
        await readItem(db);
        await db.query(Filter.type(TestSchema.Person)).run();

        const loaded = await ref.load();
        expect(loaded).toMatchObject({ name: 'in the database' });
        expect(ref.target).toBe(loaded);
      });

      test('a deleted database object hides the item', async ({ expect }) => {
        const { db, ref } = await readReference(writeBoth);
        await readItem(db);
        const person = await ref.load();
        db.remove(person);

        expect(await ref.tryLoad()).toBeUndefined();
        expect(await ref.load({ deleted: 'include' })).toBe(person);
      });
    });
  });

  test('ref.load resolves queue item when feed queue is not in knownQueues', async ({ expect }) => {
    const [spaceKey] = PublicKey.randomSequence();
    await using peer = await builder.createPeer({
      types: [Feed.Feed, TestSchema.Person, TestSchema.Container],
    });
    await using db1 = await peer.createDatabase(spaceKey);
    const testLayer1 = Database.layer(db1);

    let postRefUri = '';
    let containerId = '';
    await Effect.gen(function* () {
      const feed = yield* Database.add(Feed.make({ name: 'posts' }));
      const post = Obj.make(TestSchema.Person, { name: 'alice' });
      yield* Feed.append(feed, [post]);

      const container = yield* Database.add(Obj.make(TestSchema.Container, {}));
      Obj.update(container, (container) => {
        const mutable = container as Obj.Mutable<typeof container>;
        mutable.objects = [Ref.make(post)];
      });
      postRefUri = container.objects![0]!.uri;
      containerId = container.id;
      yield* Database.flush({ indexes: true });
    }).pipe(Effect.provide(testLayer1), EffectEx.runAndForwardErrors);

    // Fresh client: empty feed-handle cache (exercises cold cross-db ref resolution).
    await using client2 = await peer.createClient();
    await using db2 = await peer.openDatabase(spaceKey, db1.rootUrl!, { client: client2 });
    expect([...db2._knownFeedHandles()]).toHaveLength(0);

    const [container] = await db2.query(Filter.id(containerId)).run();
    const postRef = container.objects![0]!;
    expect(postRef.uri).toBe(postRefUri);

    const resolved = await postRef.load();
    expect((resolved as TestSchema.Person).name).toBe('alice');

    const postId = EID.getEntityId(postRef.uri)!;
    const indexed = await db2.query(Query.select(Filter.id(postId)).from(db2, { includeFeeds: true })).run();
    expect(indexed).toHaveLength(1);
    expect((indexed[0] as TestSchema.Person).name).toBe('alice');

    const traversed = await db2
      .query(Query.select(Filter.id(containerId)).reference('objects').from(db2, { includeFeeds: true }))
      .run();
    expect(traversed).toHaveLength(1);
    expect((traversed[0] as TestSchema.Person).name).toBe('alice');
  });

  test('query unions items across multiple feeds', async ({ expect }) => {
    await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
    const db = await peer.createDatabase();
    const testLayer = Database.layer(db);

    // Duplicate same-kind feeds occur in production: writers race on feed creation (e.g. the
    // edge's indexer-backed lookup missing a not-yet-indexed feed), so readers must be able to
    // union items across all of a space's feeds in one query.
    let feedA!: Feed.Feed;
    let feedB!: Feed.Feed;
    await Effect.gen(function* () {
      feedA = yield* Database.add(Feed.make({ name: 'trace-a', namespace: 'trace' }));
      feedB = yield* Database.add(Feed.make({ name: 'trace-b', namespace: 'trace' }));

      yield* Feed.append(feedA, [Obj.make(TestSchema.Person, { name: 'alice' })]);
      yield* Feed.append(feedB, [Obj.make(TestSchema.Person, { name: 'bob' })]);
    }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);

    const results = await db.query(Query.type(TestSchema.Person).from([feedA, feedB])).run();
    expect(results.map((person) => person.name).sort()).toEqual(['alice', 'bob']);
  });

  describe('feed namespaces', () => {
    test('Feed.append assigns data and trace namespaces in feed store', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      const testLayer = Database.layer(db);

      let dataFeed!: Feed.Feed;
      let traceFeed!: Feed.Feed;
      await Effect.gen(function* () {
        dataFeed = yield* Database.add(Feed.make({ name: 'data-feed' }));
        traceFeed = yield* Database.add(Feed.make({ name: 'trace-feed', namespace: 'trace' }));

        yield* Feed.append(dataFeed, [Obj.make(TestSchema.Person, { name: 'data-item' })]);
        yield* Feed.append(traceFeed, [Obj.make(TestSchema.Person, { name: 'trace-item' })]);
      }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);

      const feeds = await peer.host.getAllFeedsForSpace(db.spaceId);

      expect(
        feeds.find(
          (feed) => feed.feedId === dataFeed.id && feed.feedNamespace === FeedProtocol.WellKnownNamespaces.data,
        )?.blocks.length ?? 0,
      ).toBe(1);
      expect(
        feeds.find(
          (feed) => feed.feedId === traceFeed.id && feed.feedNamespace === FeedProtocol.WellKnownNamespaces.trace,
        )?.blocks.length ?? 0,
      ).toBe(1);
      expect(
        feeds.find(
          (feed) => feed.feedId === traceFeed.id && feed.feedNamespace === FeedProtocol.WellKnownNamespaces.data,
        )?.blocks.length ?? 0,
      ).toBe(0);
    });

    test('Feed.query reads trace feed items from trace namespace', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      const testLayer = Database.layer(db);

      let traceFeed!: Feed.Feed;
      await Effect.gen(function* () {
        traceFeed = yield* Database.add(Feed.make({ name: 'trace-feed', namespace: 'trace' }));
        yield* Feed.append(traceFeed, [Obj.make(TestSchema.Person, { name: 'trace-item' })]);
        const results = yield* Feed.query(traceFeed, Filter.type(TestSchema.Person)).run;
        expect(results).toHaveLength(1);
        expect((results[0] as TestSchema.Person).name).toBe('trace-item');
      }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);

      const feeds = await peer.host.getAllFeedsForSpace(db.spaceId);
      expect(
        feeds.find(
          (feed) => feed.feedId === traceFeed.id && feed.feedNamespace === FeedProtocol.WellKnownNamespaces.trace,
        )?.blocks.length ?? 0,
      ).toBe(1);
      expect(
        feeds.find(
          (feed) => feed.feedId === traceFeed.id && feed.feedNamespace === FeedProtocol.WellKnownNamespaces.data,
        )?.blocks.length ?? 0,
      ).toBe(0);
    });

    test('queue service reads trace feed items from trace namespace', async ({ expect }) => {
      await using peer = await builder.createPeer({ types: [Feed.Feed, TestSchema.Person] });
      const db = await peer.createDatabase();
      const testLayer = Database.layer(db);

      let traceFeed!: Feed.Feed;
      await Effect.gen(function* () {
        traceFeed = yield* Database.add(Feed.make({ name: 'trace-feed', namespace: 'trace' }));
        yield* Feed.append(traceFeed, [Obj.make(TestSchema.Person, { name: 'trace-item' })]);
      }).pipe(Effect.provide(testLayer), EffectEx.runAndForwardErrors);

      const feedService = await makeFeedClient(peer.host.feedService);

      const traceResult = await EffectEx.runPromise(
        feedService['FeedService.queryFeed']({
          query: {
            spaceId: db.spaceId,
            feedIds: [traceFeed.id],
            feedNamespace: FeedProtocol.WellKnownNamespaces.trace,
          },
        }),
      );
      expect(traceResult.objects?.length).toBe(1);

      const dataResult = await EffectEx.runPromise(
        feedService['FeedService.queryFeed']({
          query: {
            spaceId: db.spaceId,
            feedIds: [traceFeed.id],
            feedNamespace: FeedProtocol.WellKnownNamespaces.data,
          },
        }),
      );
      expect(dataResult.objects?.length).toBe(0);
    });
  });
});

/**
 * Bridges the host's {@link FeedService.Handlers} to an in-process effect-rpc client (no wire hop),
 * exposing the same client surface consumers use. The bridge scope is closed on test teardown.
 */
const makeFeedClient = async (handlers: FeedService.Handlers): Promise<FeedService.Client> => {
  const scope = Effect.runSync(Scope.make());
  onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
  return EffectEx.runPromise(
    makeInProcessClient(FeedService.Rpcs, handlers).pipe(Effect.provideService(Scope.Scope, scope)),
  );
};

/** Fails every insert carrying an object with `name`, passing the rest to `handlers`. */
const refusingHandlers = (handlers: FeedService.Handlers, name: string): FeedService.Handlers => ({
  ...handlers,
  'FeedService.insertIntoFeed': (...args) =>
    args[0].objects?.some((object) => object.includes(name))
      ? Effect.fail(new EchoClientError({ message: `${name} refused` }))
      : handlers['FeedService.insertIntoFeed'](...args),
});

const makeServiceClients = async (peer: EchoTestPeer, feedHandlers: FeedService.Handlers) => {
  const scope = Effect.runSync(Scope.make());
  onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
  const [dataService, queryService, feedService] = await EffectEx.runPromise(
    Effect.all([
      makeInProcessClient(DataService.Rpcs, peer.host.dataService),
      makeInProcessClient(QueryService.Rpcs, peer.host.queryService),
      makeInProcessClient(FeedService.Rpcs, feedHandlers),
    ]).pipe(Effect.provideService(Scope.Scope, scope)),
  );
  return { dataService, queryService, feedService };
};
