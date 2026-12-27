//
// Copyright 2026 DXOS.org
//

import * as SqliteClient from '@effect/sql-sqlite-node/SqliteClient';
import { describe, expect, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as SqlClient from 'effect/sql/SqlClient';

import { EntityId, SpaceId } from '@dxos/keys';
import { FeedProtocol } from '@dxos/protocols';

import { FeedStore } from './feed-store.ts';
import { selectAllBranches } from './select-all-branches.ts';

const TestLayer = SqliteClient.layer({ filename: ':memory:' });

const blockId = (block: FeedProtocol.Block) => FeedProtocol.formatBlockId(block.actorId, block.sequence);

const setup = Effect.gen(function* () {
  const spaceId = SpaceId.random();
  const feedNamespace = FeedProtocol.WellKnownNamespaces.data;
  const [feedId, otherFeedId] = [EntityId.random(), EntityId.random()];
  const store = new FeedStore({ localActorId: 'alice', assignPositions: true });
  yield* store.migrate();
  const append = (id: string, options: { forkAt?: string; feedId?: EntityId } = {}) =>
    store
      .appendLocal([
        { spaceId, feedId, feedNamespace, data: new TextEncoder().encode(JSON.stringify({ id })), ...options },
      ])
      .pipe(Effect.map(([block]) => blockId(block)));
  return { store, append, spaceId, feedNamespace, feedId, otherFeedId };
});

describe('selectAllBranches', () => {
  it.effect('a limited walk of every branch gives the start of the whole walk, from any cursor', () =>
    Effect.gen(function* () {
      const { store, append, spaceId, feedNamespace, feedId, otherFeedId } = yield* setup;
      const first = yield* append('a');
      yield* append('other', { feedId: otherFeedId });
      yield* append('b', { forkAt: first });
      yield* append('c');
      yield* append('other', { feedId: otherFeedId });
      yield* append('d', { forkAt: first });
      yield* append('e');
      const walk = (request: { direction: 'asc' | 'desc'; after?: string; limit?: number }) =>
        store
          .walk({ spaceId, feedNamespace, feedId, branch: 'all', ...request })
          .pipe(Effect.map((blocks) => blocks.map(blockId)));

      const all = yield* walk({ direction: 'asc' });
      expect(all).toHaveLength(5);
      for (const direction of ['asc', 'desc'] as const) {
        const ordered = direction === 'asc' ? all : [...all].reverse();
        for (const after of [undefined, ...all]) {
          const rest = after === undefined ? ordered : ordered.slice(ordered.indexOf(after) + 1);
          for (const limit of [0, 1, 3, 10]) {
            const request = { direction, limit, ...(after !== undefined ? { after } : {}) };
            expect({ request, blocks: yield* walk(request) }).toEqual({ request, blocks: rest.slice(0, limit) });
          }
        }
      }
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('a page reads the payloads of its own blocks only', () =>
    Effect.gen(function* () {
      yield* setup;
      const sql = yield* SqlClient.SqlClient;
      for (const desc of [true, false]) {
        for (const bound of [sql``, sql`AND blocks.insertionId > ${1}`]) {
          const [statement, params] = selectAllBranches(sql, {
            feedPrivateId: 1,
            bound,
            notExpired: sql``,
            desc,
            limit: 8,
          }).compile();
          const plan = yield* sql.unsafe<{ detail: string }>(`EXPLAIN QUERY PLAN ${statement}`, [...params]);
          const reads = plan.map(({ detail }) => detail).filter((detail) => / blocks /.test(detail));
          // The page by primary key, and the ids from an index that holds them.
          expect(reads).toEqual([
            expect.stringContaining('USING INTEGER PRIMARY KEY (rowid=?)'),
            expect.stringContaining('USING COVERING INDEX'),
          ]);
        }
      }
    }).pipe(Effect.provide(TestLayer)),
  );
});
