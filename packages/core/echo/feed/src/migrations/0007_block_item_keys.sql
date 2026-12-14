--
-- An index of the `id` each block's JSON payload carries, so a limited walk finds every block of an item
-- without decoding the feed: it keeps an item where it meets the item's first block, which may be far
-- from the item's latest.
--
-- An expression index rather than a column, so neither the append path nor a backfill changes: SQLite
-- computes it on insert, and here once for every stored block. A payload that is not JSON, such as a
-- sealed one, indexes NULL. Reads must repeat the exact expression (`ITEM_KEY` in `feed-store.ts`) for
-- SQLite to use it.
--
-- Immutable once shipped -- change the schema by adding the next numbered migration.
--
-- CreateIndex
CREATE INDEX IF NOT EXISTS "idx_blocks_feedPrivateId_itemKey" ON "blocks"(
    "feedPrivateId",
    (CASE WHEN json_valid(CAST("data" AS TEXT)) THEN json_extract(CAST("data" AS TEXT), '$.id') END),
    "insertionId"
);
