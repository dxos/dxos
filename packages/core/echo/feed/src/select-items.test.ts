//
// Copyright 2026 DXOS.org
//

import * as SqliteClient from '@effect/sql-sqlite-node/SqliteClient';
import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';

import { EntityId, SpaceId } from '@dxos/keys';
import { FeedProtocol } from '@dxos/protocols';

import { type Cypher } from './cypher.ts';
import { FeedStore } from './feed-store.ts';
import { selectItems } from './select-items.ts';
import { createInMemoryKeyProvider, createWebCryptoCypher } from './web-crypto-cypher.ts';

const TestLayer = SqliteClient.layer({ filename: ':memory:' });

const feedNamespace = FeedProtocol.WellKnownNamespaces.data;

const setup = (cypher?: Cypher) =>
  Effect.gen(function* () {
    const spaceId = SpaceId.random();
    const feedId = EntityId.random();
    const store = new FeedStore({ localActorId: 'alice', assignPositions: true, ...(cypher ? { cypher } : {}) });
    yield* store.migrate();
    const append = (payload: Record<string, unknown>, options: { forkAt?: string; feedId?: EntityId } = {}) =>
      store
        .appendLocal([
          { spaceId, feedId, feedNamespace, data: new TextEncoder().encode(JSON.stringify(payload)), ...options },
        ])
        .pipe(Effect.map(([block]) => FeedProtocol.formatBlockId(block.actorId, block.sequence)));
    const read = (...itemIds: string[]) =>
      store
        .queryItems({ spaceId, feedNamespace, feedId, itemIds })
        .pipe(Effect.map((blocks) => blocks.map(({ data }) => JSON.parse(new TextDecoder().decode(data)))));
    return { append, read };
  });

describe('FeedStore.queryItems', () => {
  it.effect('gives every block of the named items, on every branch, and of no other item or feed', () =>
    Effect.gen(function* () {
      const { append, read } = yield* setup();
      const first = yield* append({ id: 'a', version: 1 });
      yield* append({ id: 'b', version: 1 });
      yield* append({ id: 'a', version: 2 }, { forkAt: first });
      yield* append({ id: 'c', version: 1 });
      yield* append({ id: 'a', version: 3 }, { feedId: EntityId.random() });
      yield* append({ version: 'none' });

      expect(yield* read('a')).toEqual([
        { id: 'a', version: 1 },
        { id: 'a', version: 2 },
      ]);
      expect(yield* read('c', 'b')).toEqual([
        { id: 'b', version: 1 },
        { id: 'c', version: 1 },
      ]);
      expect(yield* read('missing')).toEqual([]);
      expect(yield* read()).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('gives the sealed blocks opened, since a sealed block hides its item', () =>
    Effect.gen(function* () {
      const keyProvider = yield* Effect.promise(() => createInMemoryKeyProvider());
      const { append, read } = yield* setup(createWebCryptoCypher({ keyProvider }));
      yield* append({ id: 'a' });
      yield* append({ id: 'b' });
      expect(yield* read('a')).toEqual([{ id: 'a' }, { id: 'b' }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('names any number of items in one statement variable', () =>
    Effect.gen(function* () {
      const { append, read } = yield* setup();
      yield* append({ id: 'a' });
      yield* append({ id: 'b' });
      const absent = Array.from({ length: 200 }, (_, index) => `absent-${index}`);
      expect(yield* read(...absent, 'a')).toEqual([{ id: 'a' }]);

      const sql = yield* SqlClient.SqlClient;
      const args = { feedPrivateId: 1, notExpired: sql`` };
      const [, one] = selectItems(sql, { ...args, itemIds: ['a'] }).compile();
      const [, many] = selectItems(sql, { ...args, itemIds: absent }).compile();
      expect(many).toHaveLength(one.length);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('finds the items by the index of item ids', () =>
    Effect.gen(function* () {
      yield* setup();
      const sql = yield* SqlClient.SqlClient;
      const [statement, params] = selectItems(sql, {
        feedPrivateId: 1,
        itemIds: ['a', 'b'],
        notExpired: sql``,
      }).compile();
      const plan = yield* sql.unsafe<{ detail: string }>(`EXPLAIN QUERY PLAN ${statement}`, [...params]);
      const reads = plan.map(({ detail }) => detail).filter((detail) => / blocks /.test(detail));
      expect(reads).toEqual([
        expect.stringContaining('USING INTEGER PRIMARY KEY (rowid=?)'),
        expect.stringContaining('idx_blocks_feedPrivateId_itemKey (feedPrivateId=? AND <expr>=?)'),
        expect.stringContaining('idx_blocks_feedPrivateId_itemKey (feedPrivateId=? AND <expr>=?)'),
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
