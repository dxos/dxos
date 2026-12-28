//
// Copyright 2026 DXOS.org
//

import type * as SqlClient from 'effect/sql/SqlClient';
import type * as Statement from 'effect/sql/Statement';

import { type FeedProtocol } from '@dxos/protocols';

/**
 * The statement that reads one feed's blocks of every branch, in local order.
 *
 * @performance No index holds a feed's blocks in local order, so SQLite sorts them. With a `limit` the sort covers
 * only the block ids, which an index holds, and the payloads are read for the page alone.
 * On a replica, a feed with `maxAge` also reads each row of the feed for its expiry, but not a payload that overflows.
 */
export const selectAllBranches = (
  sql: SqlClient.SqlClient,
  args: {
    readonly feedPrivateId: number;
    readonly bound: Statement.Fragment;
    readonly notExpired: Statement.Fragment;
    readonly desc: boolean;
    readonly limit: number | undefined;
  },
): Statement.Statement<FeedProtocol.Block> => {
  const { feedPrivateId, bound, notExpired, limit } = args;
  const order = sql.literal(args.desc ? 'DESC' : 'ASC');
  const matching = sql`blocks.feedPrivateId = ${feedPrivateId} ${bound} ${notExpired}`;
  const page =
    limit === undefined
      ? matching
      : sql`blocks.insertionId IN (
            SELECT blocks.insertionId FROM blocks WHERE ${matching} ORDER BY blocks.insertionId ${order} LIMIT ${limit}
          )`;
  return sql<FeedProtocol.Block>`
      SELECT blocks.*, feeds.feedId, feeds.feedNamespace
      FROM blocks JOIN feeds ON blocks.feedPrivateId = feeds.feedPrivateId
      WHERE ${page}
      ORDER BY blocks.insertionId ${order}
    `;
};
