-- Which row a `hash` or `column` object id names; `key` is a JSON array of strings.
CREATE TABLE IF NOT EXISTS "mountIds" (
  "id" TEXT PRIMARY KEY,
  "mount" TEXT,
  "tableName" TEXT,
  "key" TEXT
);
