//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';
import { describe, onTestFinished, test } from 'vitest';

import { Filter, Order, Query } from '@dxos/echo';
import { EchoFeedCodec, KEY_FEED_BRANCH, type QueryAST } from '@dxos/echo-protocol';
import { ATTR_DELETED, ATTR_META, ATTR_TYPE } from '@dxos/echo/internal';
import * as RuntimeProvider from '@dxos/effect/RuntimeProvider';
import { type Cypher, FeedStore, createInMemoryKeyProvider, createWebCryptoCypher } from '@dxos/feed';
import { EntityMetaIndex, IndexEngine, type IndexerObject, ObjectSnapshotIndex } from '@dxos/index-core';
import { DXN, EID, EntityId, SpaceId } from '@dxos/keys';
import { LogLevel, type LogProcessor, log } from '@dxos/log';
import { FeedProtocol } from '@dxos/protocols';
import { QueryReactivity } from '@dxos/protocols/buf/dxos/echo/query_pb';

import { AutomergeHost } from '../automerge/index.ts';
import { SpaceStateManager } from '../db-host/space-state-manager.ts';
import { createTestSqliteRuntime } from '../testing/index.ts';
import { QueryExecutor } from './query-executor.ts';

describe('QueryExecutor', () => {
  test('a skip(k).limit(n) feed read loads only the n documents it returns', async ({ expect }) => {
    const { runtime, indexEngine, feedUri, objectIds } = await setupFeed(8);
    const executor = new QueryExecutor({
      indexEngine,
      runtime,
      automergeHost: new AutomergeHost({ runtime }),
      spaceStateManager: new SpaceStateManager({ runtime }),
      queryId: 'test',
      query: Query.select(Filter.everything())
        .orderBy(Order.natural('desc'))
        .skip(3)
        .limit(2)
        .from([{ _tag: 'feed', feedUri }]).ast,
      reactivity: QueryReactivity.ONE_SHOT,
      executor: 'memory',
    });
    await executor.open();
    onTestFinished(async () => {
      await executor.close();
    });

    await executor.execQuery();

    expect((await executor.getResults()).map((result) => result.id)).toEqual([objectIds[4], objectIds[3]]);
    const select = executor.trace.children.find((child) => child.name === 'Select');
    expect(select?.documentsLoaded).toBe(2);
  });

  // Main rows sort first, so a limit applied before the branch filter would return none of the branch.
  for (const mode of ['memory', 'sql'] as const) {
    test(`a branch-scoped feed read applies its limit after the branch filter (${mode})`, async ({ expect }) => {
      const branch = EntityId.random();
      const { runtime, indexEngine, feedUri, objectIds } = await setupFeed(6, (index) =>
        index < 3 ? undefined : branch,
      );
      const run = async (branches: QueryAST.FeedScope['branches'], limit: number) => {
        const executor = new QueryExecutor({
          indexEngine,
          runtime,
          automergeHost: new AutomergeHost({ runtime }),
          spaceStateManager: new SpaceStateManager({ runtime }),
          queryId: 'test',
          query: Query.select(Filter.everything())
            .orderBy(Order.natural('asc'))
            .limit(limit)
            .from([{ _tag: 'feed', feedUri, branches }]).ast,
          reactivity: QueryReactivity.ONE_SHOT,
          executor: mode,
          sql: await RuntimeProvider.runPromise(runtime)(SqlClient.SqlClient),
        });
        await executor.open();
        onTestFinished(async () => {
          await executor.close();
        });
        await executor.execQuery();
        return (await executor.getResults()).map((result) => result.id);
      };

      expect(await run([branch], 2)).toEqual(objectIds.slice(3, 5));
      expect(await run([null], 10)).toEqual(objectIds.slice(0, 3));
      // An unfiltered feed read is a default read, so it covers only the main branch.
      expect(await run(undefined, 10)).toEqual(objectIds.slice(0, 3));
      expect(await run('all', 10)).toEqual(objectIds);
    });
  }

  test('a branch of a feed whose index holds only main is read from the feed store', async ({ expect }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const spaceId = SpaceId.random();
    const feedId = EntityId.random();
    const { indexEngine, feedStore, branch } = await RuntimeProvider.runPromise(runtime)(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const indexEngine = new IndexEngine(sql);
        yield* indexEngine.migrate();
        const feedStore = new FeedStore({ localActorId: 'actor-id', assignPositions: false });
        yield* feedStore.migrate();
        const append = (name: string, intent: { forkAt: string } | { branch?: string } = {}) =>
          feedStore
            .appendLocal([
              {
                spaceId,
                feedId,
                feedNamespace: FeedProtocol.WellKnownNamespaces.data,
                data: EchoFeedCodec.encode({
                  id: EntityId.random(),
                  [ATTR_TYPE]: DXN.make('com.example.type.item', '0.1.0'),
                  name,
                }),
                ...intent,
              },
            ])
            .pipe(Effect.map(([block]) => EchoFeedCodec.blockId(block.actorId, block.sequence)));
        const main1 = yield* append('main-1');
        const branch = yield* append('branch-1', { forkAt: main1 });
        yield* append('main-2');
        yield* append('branch-2', { branch });
        return { indexEngine, feedStore, branch };
      }),
    );
    const executor = new QueryExecutor({
      indexEngine,
      runtime,
      automergeHost: new AutomergeHost({ runtime }),
      spaceStateManager: new SpaceStateManager({ runtime }),
      queryId: 'test',
      query: Query.select(Filter.everything()).from([
        { _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), branches: [branch] },
      ]).ast,
      reactivity: QueryReactivity.ONE_SHOT,
      executor: 'memory',
      feedStore,
    });
    await executor.open();
    onTestFinished(async () => {
      await executor.close();
    });
    await executor.execQuery();

    // Nothing was indexed, so every item came from the store, and only the branch's.
    const results = await executor.getResults();
    expect(results.map((result) => nameOf(result.documentJson)).sort()).toEqual(['branch-1', 'branch-2']);
  });

  test('a query by id over every feed leaves out a damaged block and warns of it once', async ({ expect }) => {
    const id = EntityId.random();
    const { run, feed } = await setupStoreFeed([
      EchoFeedCodec.encode({ id, [ATTR_TYPE]: ITEM_TYPE, name: 'before' }),
      new TextEncoder().encode('not JSON'),
      EchoFeedCodec.encode({ id, name: 'after' }),
    ]);
    const warnings: unknown[] = [];
    const collect: LogProcessor = (_, entry) => {
      if (entry.level === LogLevel.WARN && entry.message?.includes('not JSON')) {
        warnings.push(entry.computedContext);
      }
    };
    onTestFinished(log.addProcessor(collect));

    expect(await run(Filter.id(id))).toEqual([[id, 'after']]);
    expect(await run(Filter.id(EntityId.random()))).toEqual([]);
    await expect(run(Filter.everything())).rejects.toThrow(SyntaxError);
    expect(warnings).toEqual([
      expect.objectContaining({
        feedId: feed.feedId,
        blocks: JSON.stringify([{ blockId: FeedProtocol.formatBlockId('actor-id', 1), position: null }]),
      }),
    ]);
  });

  test('a query by id fails on an encrypted block that does not open to JSON', async ({ expect }) => {
    const id = EntityId.random();
    const { run } = await setupStoreFeed(
      [EchoFeedCodec.encode({ id, [ATTR_TYPE]: ITEM_TYPE, name: 'item' }), new TextEncoder().encode('not JSON')],
      createWebCryptoCypher({ keyProvider: await createInMemoryKeyProvider() }),
    );
    await expect(run(Filter.id(id))).rejects.toThrow(SyntaxError);
  });

  // SQLite parses JSON to 1000 levels only, so the index of item ids does not know these blocks.
  test('a query by id finds a new object nested 1100 levels deep', async ({ expect }) => {
    const id = EntityId.random();
    const { run } = await setupStoreFeed([
      EchoFeedCodec.encode({ id, [ATTR_TYPE]: ITEM_TYPE, name: 'deep', body: nested(1_100) }),
    ]);
    expect(await run(Filter.id(id))).toEqual([[id, 'deep']]);
    expect(await run(Filter.id(EntityId.random()))).toEqual([]);
  });

  test('a query by id gives the new version of an object updated to 1100 levels', async ({ expect }) => {
    const id = EntityId.random();
    const { run } = await setupStoreFeed([
      EchoFeedCodec.encode({ id, [ATTR_TYPE]: ITEM_TYPE, name: 'before' }),
      EchoFeedCodec.encode({ id, [ATTR_TYPE]: ITEM_TYPE, name: 'after', body: nested(1_100) }),
    ]);
    expect(await run(Filter.id(id))).toEqual([[id, 'after']]);
  });

  test('a limited backward walk gives the items of the whole walk and returns only their blocks', async ({
    expect,
  }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const spaceId = SpaceId.random();
    const feedId = EntityId.random();
    const [typeA, typeB] = [DXN.make('com.example.type.a', '0.1.0'), DXN.make('com.example.type.b', '0.1.0')];
    const ids = Array.from({ length: 300 }, () => EntityId.random());
    const { indexEngine, feedStore } = await RuntimeProvider.runPromise(runtime)(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const indexEngine = new IndexEngine(sql);
        yield* indexEngine.migrate();
        const feedStore = new FeedStore({ localActorId: 'actor-id', assignPositions: false });
        yield* feedStore.migrate();
        const block = (data: Record<string, unknown>) => ({
          spaceId,
          feedId,
          feedNamespace: FeedProtocol.WellKnownNamespaces.data,
          data: EchoFeedCodec.encode(data),
        });
        yield* feedStore.appendLocal(
          ids.map((id, index) => block({ id, [ATTR_TYPE]: index % 3 === 0 ? typeB : typeA, name: `item-${index}` })),
        );
        // The newest block updates the oldest item, and a partial block renames the newest one.
        yield* feedStore.appendLocal([block({ id: ids[299], name: 'renamed' })]);
        yield* feedStore.appendLocal([block({ id: ids[0], [ATTR_TYPE]: typeB, name: 'item-0 v2' })]);
        return { indexEngine, feedStore };
      }),
    );
    const walk = async (filter: Filter.Any, limit?: number) => {
      const query = Query.select(filter)
        .from([{ _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), walk: {} }])
        .orderBy(Order.natural('desc'));
      const executor = new QueryExecutor({
        indexEngine,
        runtime,
        automergeHost: new AutomergeHost({ runtime }),
        spaceStateManager: new SpaceStateManager({ runtime }),
        queryId: 'test',
        query: (limit === undefined ? query : query.limit(limit)).ast,
        reactivity: QueryReactivity.ONE_SHOT,
        executor: 'memory',
        feedStore,
      });
      await executor.open();
      onTestFinished(async () => {
        await executor.close();
      });
      await executor.execQuery();
      const results = (await executor.getResults()).map((result) => [result.id, nameOf(result.documentJson)]);
      const read = executor.trace.children.find((child) => child.name === 'Select')?.documentsLoaded;
      return { results, read };
    };

    const whole = await walk(Filter.everything());
    expect(whole.read).toBe(302);
    const head = await walk(Filter.everything(), 3);
    expect(head.results).toEqual(whole.results.slice(0, 3));
    expect(head.results).toEqual([
      [ids[299], 'renamed'],
      [ids[298], 'item-298'],
      [ids[297], 'item-297'],
    ]);
    // The store returns the two blocks of the renamed item and one each for the others; its scan is not counted.
    expect(head.read).toBe(4);

    // A selective filter reads further pages until it keeps enough.
    const typed = await walk(Filter.type(typeB), 2);
    expect(typed.results).toEqual((await walk(Filter.type(typeB))).results.slice(0, 2));
    expect(typed.read).toBeLessThan(20);
  });

  test("a read of a branch the store has no feed for yet wakes on the feed's first block", async ({ expect }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const spaceId = SpaceId.random();
    const feedId = EntityId.random();
    const { indexEngine, feedStore } = await RuntimeProvider.runPromise(runtime)(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const indexEngine = new IndexEngine(sql);
        yield* indexEngine.migrate();
        const feedStore = new FeedStore({ localActorId: 'actor-id', assignPositions: false });
        yield* feedStore.migrate();
        return { indexEngine, feedStore };
      }),
    );
    const executor = new QueryExecutor({
      indexEngine,
      runtime,
      automergeHost: new AutomergeHost({ runtime }),
      spaceStateManager: new SpaceStateManager({ runtime }),
      queryId: 'test',
      query: Query.select(Filter.everything()).from([
        { _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), branches: ['branch'] },
      ]).ast,
      reactivity: QueryReactivity.REACTIVE,
      executor: 'memory',
      feedStore,
    });
    await executor.open();
    onTestFinished(async () => {
      await executor.close();
    });
    await executor.execQuery();

    expect(executor.matchesHint({ queueIds: new Set([feedId]), storeBlocks: true })).toBe(true);
    expect(executor.matchesHint({ queueIds: new Set([EntityId.random()]), storeBlocks: true })).toBe(false);
  });

  test('a limited walk keeps the plan steps that follow its limit', async ({ expect }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const spaceId = SpaceId.random();
    const feedId = EntityId.random();
    const [typeA, typeB] = [DXN.make('com.example.type.a', '0.1.0'), DXN.make('com.example.type.b', '0.1.0')];
    const { indexEngine, feedStore } = await RuntimeProvider.runPromise(runtime)(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const indexEngine = new IndexEngine(sql);
        yield* indexEngine.migrate();
        const feedStore = new FeedStore({ localActorId: 'actor-id', assignPositions: false });
        yield* feedStore.migrate();
        yield* feedStore.appendLocal(
          [
            { type: typeA, name: 'a' },
            { type: typeB, name: 'b' },
          ].map(({ type, name }) => ({
            spaceId,
            feedId,
            feedNamespace: FeedProtocol.WellKnownNamespaces.data,
            data: EchoFeedCodec.encode({ id: EntityId.random(), [ATTR_TYPE]: type, name }),
          })),
        );
        return { indexEngine, feedStore };
      }),
    );
    const run = async (query: Query.Any) => {
      const executor = new QueryExecutor({
        indexEngine,
        runtime,
        automergeHost: new AutomergeHost({ runtime }),
        spaceStateManager: new SpaceStateManager({ runtime }),
        queryId: 'test',
        query: query.ast,
        reactivity: QueryReactivity.ONE_SHOT,
        executor: 'memory',
        feedStore,
      });
      await executor.open();
      onTestFinished(async () => {
        await executor.close();
      });
      await executor.execQuery();
      return (await executor.getResults()).map((result) => nameOf(result.documentJson));
    };
    const walk = Query.select(Filter.everything()).from([
      { _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), walk: {} },
    ]);

    const walkAll = Query.select(Filter.everything()).from([
      { _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), walk: { branch: 'all' } },
    ]);

    // The limit picks a, and the filter after it drops a.
    for (const query of [walk, walkAll]) {
      expect(await run(query.orderBy(Order.natural('asc')).limit(1).select(Filter.type(typeB)))).toEqual([]);
      // A later limit caps the select step, which must not pull the filter before the first limit.
      expect(await run(query.orderBy(Order.natural('asc')).limit(1).select(Filter.type(typeB)).limit(2))).toEqual([]);
      expect(await run(query.orderBy(Order.natural('asc')).limit(2).select(Filter.type(typeB)).limit(1))).toEqual([
        'b',
      ]);
    }
    // An order that disagrees with an earlier one re-sorts what the limit chose, whichever comes last.
    expect(await run(walk.orderBy(Order.natural('desc')).orderBy(Order.natural('asc')).limit(1))).toEqual(['a']);
    expect(await run(walk.orderBy(Order.natural('asc')).limit(1).orderBy(Order.natural('desc')))).toEqual(['a']);
    expect(await run(walk.orderBy(Order.natural('desc')).limit(1).orderBy(Order.natural('asc')))).toEqual(['b']);
    // A subquery walks with its own plan, not the limit and filters of the query that holds it.
    const names = walk.select(Filter.type(typeA)).project('name');
    expect(
      await run(
        Query.select(Filter.type(typeB, { name: Filter.in(names) }))
          .from([{ _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), walk: {} }])
          .limit(1),
      ),
    ).toEqual([]);
    expect(
      await run(
        Query.select(Filter.type(typeA, { name: Filter.in(names) }))
          .from([{ _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), walk: {} }])
          .limit(1),
      ),
    ).toEqual(['a']);
  });

  test('every page of a limited backward walk of the root stays on the root', async ({ expect }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const spaceId = SpaceId.random();
    const feedId = EntityId.random();
    const [typeA, typeB] = [DXN.make('com.example.type.a', '0.1.0'), DXN.make('com.example.type.b', '0.1.0')];
    const [x, y, w, z] = Array.from({ length: 4 }, () => EntityId.random());
    const { indexEngine, feedStore } = await RuntimeProvider.runPromise(runtime)(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const indexEngine = new IndexEngine(sql);
        yield* indexEngine.migrate();
        const feedStore = new FeedStore({ localActorId: 'actor-id', assignPositions: false });
        yield* feedStore.migrate();
        const append = (data: Record<string, unknown>, options: { forkAt: string } | { branch: string } | {} = {}) =>
          feedStore
            .appendLocal([
              {
                spaceId,
                feedId,
                feedNamespace: FeedProtocol.WellKnownNamespaces.data,
                data: EchoFeedCodec.encode(data),
                ...options,
              },
            ])
            .pipe(Effect.map(([block]) => EchoFeedCodec.blockId(block.actorId, block.sequence)));
        yield* append({ id: x, [ATTR_TYPE]: typeB, name: 'x' });
        const y1 = yield* append({ id: y, [ATTR_TYPE]: typeA, name: 'y' });
        // A branch forks at y; its base is an item the filter rejects, and it edits x.
        const w1 = yield* append({ id: w, [ATTR_TYPE]: typeA, name: 'w' }, { forkAt: y1 });
        yield* append({ id: x, [ATTR_TYPE]: typeB, name: 'x on w' }, { branch: w1 });
        yield* append({ id: z, [ATTR_TYPE]: typeB, name: 'z' });
        return { indexEngine, feedStore };
      }),
    );
    const executor = new QueryExecutor({
      indexEngine,
      runtime,
      automergeHost: new AutomergeHost({ runtime }),
      spaceStateManager: new SpaceStateManager({ runtime }),
      queryId: 'test',
      query: Query.select(Filter.type(typeB))
        .from([{ _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), walk: { forks: true } }])
        .orderBy(Order.natural('desc'))
        .limit(2).ast,
      reactivity: QueryReactivity.ONE_SHOT,
      executor: 'memory',
      feedStore,
    });
    await executor.open();
    onTestFinished(async () => {
      await executor.close();
    });
    await executor.execQuery();

    // The first page ends at the base of w, so the second resumes after a block of w, yet still reads the root.
    const results = (await executor.getResults()).map((result) => nameOf(result.documentJson));
    expect(results).toEqual(['z', 'x']);
  });

  test('a limited walk keeps the items after one whose first block a trim deletes between pages', async ({
    expect,
  }) => {
    const { runtime, dispose } = createTestSqliteRuntime();
    onTestFinished(() => dispose());
    const spaceId = SpaceId.random();
    const feedId = EntityId.random();
    const [typeA, typeB] = [DXN.make('com.example.type.a', '0.1.0'), DXN.make('com.example.type.b', '0.1.0')];
    const [a, b] = [EntityId.random(), EntityId.random()];
    const feed = { spaceId, feedId, feedNamespace: FeedProtocol.WellKnownNamespaces.data };
    const { indexEngine, feedStore } = await RuntimeProvider.runPromise(runtime)(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const indexEngine = new IndexEngine(sql);
        yield* indexEngine.migrate();
        const feedStore = new FeedStore({ localActorId: 'actor-id', assignPositions: true });
        yield* feedStore.migrate();
        // a, then b, then a again: the walk places a at its first block, before b.
        yield* feedStore.appendLocal(
          [
            { id: a, [ATTR_TYPE]: typeA, name: 'a' },
            { id: b, [ATTR_TYPE]: typeB, name: 'b' },
            { id: a, [ATTR_TYPE]: typeA, name: 'a v2' },
          ].map((data) => ({ ...feed, data: EchoFeedCodec.encode(data) })),
        );
        return { indexEngine, feedStore };
      }),
    );
    // Before the second page, retention deletes the first block of a, the one the walk resumes after.
    let walks = 0;
    const trimming = new Proxy(feedStore, {
      get: (target, property, receiver) =>
        property === 'walk'
          ? (request: Parameters<FeedStore['walk']>[0]) =>
              walks++ === 1
                ? Effect.flatMap(target.setFeedOptions({ ...feed, options: { retention: { maxLength: 2 } } }), () =>
                    target.walk(request),
                  )
                : target.walk(request)
          : Reflect.get(target, property, receiver),
    });
    const executor = new QueryExecutor({
      indexEngine,
      runtime,
      automergeHost: new AutomergeHost({ runtime }),
      spaceStateManager: new SpaceStateManager({ runtime }),
      queryId: 'test',
      query: Query.select(Filter.type(typeB))
        .from([{ _tag: 'feed', feedUri: EID.make({ spaceId, entityId: feedId }), walk: {} }])
        .limit(1).ast,
      reactivity: QueryReactivity.ONE_SHOT,
      executor: 'memory',
      feedStore: trimming,
    });
    await executor.open();
    onTestFinished(async () => {
      await executor.close();
    });
    await executor.execQuery();

    expect(walks).toBeGreaterThan(1);
    expect((await executor.getResults()).map((result) => nameOf(result.documentJson))).toEqual(['b']);
  });
});

/** The `name` property of a result's serialized document. */
const nameOf = (documentJson: string | undefined): unknown => {
  const value: unknown = documentJson === undefined ? undefined : JSON.parse(documentJson);
  return typeof value === 'object' && value !== null && 'name' in value ? value.name : undefined;
};

/**
 * Indexes `count` blocks of one feed, returning their ids in natural (ascending) order; `branchOf`
 * places the block at each index on a branch.
 */
const setupFeed = async (count: number, branchOf: (index: number) => string | undefined = () => undefined) => {
  const { runtime, dispose } = createTestSqliteRuntime();
  onTestFinished(() => dispose());
  const spaceId = SpaceId.random();
  const queueId = EntityId.random();
  const objectIds = Array.from({ length: count }, () => EntityId.random()).sort();
  const indexEngine = await RuntimeProvider.runPromise(runtime)(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const indexEngine = new IndexEngine(sql);
      yield* indexEngine.migrate();
      const objects = objectIds.map((id, index): IndexerObject => {
        const branch = branchOf(index);
        return {
          spaceId,
          queueId,
          queueNamespace: 'data',
          documentId: null,
          recordId: null,
          queuePosition: null,
          createdAt: null,
          updatedAt: 1,
          data: {
            id,
            [ATTR_TYPE]: DXN.make('com.example.type.item', '0.1.0'),
            [ATTR_DELETED]: false,
            ...(branch !== undefined ? { [ATTR_META]: { keys: [{ source: KEY_FEED_BRANCH, id: branch }] } } : {}),
          },
        };
      });
      const meta = new EntityMetaIndex(sql);
      yield* meta.update(objects);
      yield* meta.lookupRecordIds(objects);
      yield* new ObjectSnapshotIndex(sql).update(objects);
      return indexEngine;
    }),
  );
  return { runtime, indexEngine, feedUri: EID.make({ spaceId, entityId: queueId }), objectIds };
};

const ITEM_TYPE = DXN.make('com.example.type.item', '0.1.0');

const nested = (levels: number): Record<string, unknown> => {
  let value: Record<string, unknown> = {};
  for (let level = 1; level < levels; level++) {
    value = { value };
  }
  return value;
};

/** A feed with indexing disabled that holds `payloads`, and a query over every feed of its space. */
const setupStoreFeed = async (payloads: readonly Uint8Array[], cypher?: Cypher) => {
  const { runtime, dispose } = createTestSqliteRuntime();
  onTestFinished(() => dispose());
  const spaceId = SpaceId.random();
  const feed = { spaceId, feedId: EntityId.random(), feedNamespace: FeedProtocol.WellKnownNamespaces.data };
  const { indexEngine, feedStore } = await RuntimeProvider.runPromise(runtime)(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const indexEngine = new IndexEngine(sql);
      yield* indexEngine.migrate();
      const feedStore = new FeedStore({ localActorId: 'actor-id', assignPositions: false, cypher });
      yield* feedStore.migrate();
      yield* feedStore.setFeedOptions({ ...feed, options: { indexing: { enabled: false } } });
      for (const data of payloads) {
        yield* feedStore.appendLocal([{ ...feed, data }]);
      }
      return { indexEngine, feedStore };
    }),
  );
  const run = async (filter: Filter.Any) => {
    const executor = new QueryExecutor({
      indexEngine,
      runtime,
      automergeHost: new AutomergeHost({ runtime }),
      spaceStateManager: new SpaceStateManager({ runtime }),
      queryId: 'test',
      query: Query.select(filter).from([{ _tag: 'space', spaceId, includeAllFeeds: true }]).ast,
      reactivity: QueryReactivity.ONE_SHOT,
      executor: 'memory',
      feedStore,
    });
    await executor.open();
    onTestFinished(async () => {
      await executor.close();
    });
    await executor.execQuery();
    return (await executor.getResults()).map((result) => [result.id, nameOf(result.documentJson)]);
  };
  return { run, feed };
};
