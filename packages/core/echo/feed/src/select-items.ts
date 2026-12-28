//
// Copyright 2026 DXOS.org
//

import type * as SqlClient from 'effect/sql/SqlClient';
import type * as Statement from 'effect/sql/Statement';

import { type FeedProtocol } from '@dxos/protocols';

/**
 * The `id` of a block's JSON payload, as migration 0007 indexes it; SQLite uses the index only for this exact
 * expression. A payload that is not JSON (a sealed one) has none.
 */
export const ITEM_KEY =
  "CASE WHEN json_valid(CAST(blocks.data AS TEXT)) THEN json_extract(CAST(blocks.data AS TEXT), '$.id') END";

/**
 * The statement that reads the blocks of the items `itemIds` names in one feed, and every sealed block, in local order.
 */
export const selectItems = (
  sql: SqlClient.SqlClient,
  args: {
    readonly feedPrivateId: number;
    readonly itemIds: readonly string[];
    readonly notExpired: Statement.Fragment;
  },
): Statement.Statement<FeedProtocol.Block> => {
  const itemKey = sql.literal(ITEM_KEY);
  // One variable for all the ids, since Durable Object SQLite binds at most 100 per statement.
  const itemIds = JSON.stringify(args.itemIds);
  return sql<FeedProtocol.Block>`
      SELECT blocks.*, feeds.feedId, feeds.feedNamespace
      FROM blocks JOIN feeds ON blocks.feedPrivateId = feeds.feedPrivateId
      WHERE blocks.insertionId IN (
        SELECT blocks.insertionId FROM blocks
          WHERE blocks.feedPrivateId = ${args.feedPrivateId} AND ${itemKey} IN (SELECT value FROM json_each(${itemIds}))
        UNION ALL
        SELECT blocks.insertionId FROM blocks
          WHERE blocks.feedPrivateId = ${args.feedPrivateId} AND ${itemKey} IS NULL AND blocks.encryptionKeyId IS NOT NULL
      )
      ${args.notExpired}
      ORDER BY blocks.insertionId ASC
    `;
};
