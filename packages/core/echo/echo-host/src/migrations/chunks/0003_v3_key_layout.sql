-- automerge-repo 3.x keys Subduction records as `subduction/ids/<tree>` and
-- `subduction/trees/<tree>/{commits,fragments}/{signed,blob}/<head>`, where 2.x encoded
-- `[subduction, <family>, <tree>, <head>]` segments joined by `-` (a `-` inside a segment as `%2D`).
-- Tree ids and heads are 64 hex characters in both layouts and the record bytes are unchanged, so
-- the move is a rename. The length guards keep any key that is not exactly one well-formed record.
UPDATE OR REPLACE automerge_chunks
SET key = 'subduction/ids/' || substr(key, 16, 64)
WHERE key GLOB 'subduction-ids-*' AND length(key) = 79;

UPDATE OR REPLACE automerge_chunks
SET key = 'subduction/trees/' || substr(key, 20, 64) || '/commits/signed/' || substr(key, 85, 64)
WHERE key GLOB 'subduction-commits-*' AND length(key) = 148;

UPDATE OR REPLACE automerge_chunks
SET key = 'subduction/trees/' || substr(key, 18, 64) || '/commits/blob/' || substr(key, 83, 64)
WHERE key GLOB 'subduction-blobs-*' AND length(key) = 146;

UPDATE OR REPLACE automerge_chunks
SET key = 'subduction/trees/' || substr(key, 22, 64) || '/fragments/signed/' || substr(key, 87, 64)
WHERE key GLOB 'subduction-fragments-*' AND length(key) = 150;

UPDATE OR REPLACE automerge_chunks
SET key = 'subduction/trees/' || substr(key, 29, 64) || '/fragments/blob/' || substr(key, 94, 64)
WHERE key GLOB 'subduction-fragment%2Dblobs-*' AND length(key) = 157;

-- 3.x refuses to load a tree holding a signed record without its blob, or the reverse; 2.x wrote
-- each half separately, so an interrupted save can have left one alone. Neither half is usable
-- without the other.
DELETE FROM automerge_chunks
WHERE key GLOB 'subduction/trees/*/commits/signed/*'
  AND NOT EXISTS (
    SELECT 1 FROM automerge_chunks AS other
    WHERE other.key = replace(automerge_chunks.key, '/commits/signed/', '/commits/blob/')
  );

DELETE FROM automerge_chunks
WHERE key GLOB 'subduction/trees/*/commits/blob/*'
  AND NOT EXISTS (
    SELECT 1 FROM automerge_chunks AS other
    WHERE other.key = replace(automerge_chunks.key, '/commits/blob/', '/commits/signed/')
  );

DELETE FROM automerge_chunks
WHERE key GLOB 'subduction/trees/*/fragments/signed/*'
  AND NOT EXISTS (
    SELECT 1 FROM automerge_chunks AS other
    WHERE other.key = replace(automerge_chunks.key, '/fragments/signed/', '/fragments/blob/')
  );

DELETE FROM automerge_chunks
WHERE key GLOB 'subduction/trees/*/fragments/blob/*'
  AND NOT EXISTS (
    SELECT 1 FROM automerge_chunks AS other
    WHERE other.key = replace(automerge_chunks.key, '/fragments/blob/', '/fragments/signed/')
  );

-- The backend lists trees from their id markers, so a tree with records but no marker would be invisible.
INSERT OR IGNORE INTO automerge_chunks (key, data)
SELECT DISTINCT 'subduction/ids/' || substr(key, 18, 64), x''
FROM automerge_chunks
WHERE key GLOB 'subduction/trees/*';
