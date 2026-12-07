-- A report's discussion: what was found, why it waits, what was done. `status` gains `blocked`
-- (waiting on a decision) beside `open` and `closed`; the column is free text, so no table change.
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report INTEGER NOT NULL REFERENCES reports (number) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  author TEXT NOT NULL,
  text TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS comments_report ON comments (report, id);
