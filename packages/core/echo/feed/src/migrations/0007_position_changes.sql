--
-- Position changes: one row per block whose position the store set after inserting it, numbered by
-- a local id that only grows. A reader follows positions by `changeId`, not by position, so a
-- position the authority reassigns below one it already gave (after a reset, a clear or an eviction)
-- is still new to the reader. Setting a block's position again replaces its row with a new id.
--
-- Local and derived, like `trimmed_blocks`: no foreign key, and the store deletes a block's row with
-- the block.
--
-- Backfilled with every positioned block, so a reader that missed a reassigned position before this
-- migration reads it again.
--
-- Not idempotent, by design: `feed_migrations` guarantees it runs exactly once. Immutable once
-- shipped -- change the schema by adding the next numbered migration.
--
-- CreateTable
CREATE TABLE IF NOT EXISTS "position_changes" (
    "changeId" INTEGER PRIMARY KEY AUTOINCREMENT,
    "insertionId" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "idx_position_changes_insertionId" ON "position_changes"("insertionId");

-- Backfill
INSERT INTO "position_changes" ("insertionId")
SELECT "insertionId" FROM "blocks" WHERE "position" IS NOT NULL ORDER BY "insertionId";
