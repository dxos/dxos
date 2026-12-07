-- Reports filed from the web UI: what the user wrote, what the page showed, and where it ran. One file
-- per user rather than per indexed repository, so every server files into the same tracker.
-- `number` is the visible id (`C-<number>`), never reused: AUTOINCREMENT keeps a deleted row's number retired.
CREATE TABLE IF NOT EXISTS reports (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  created INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  text TEXT NOT NULL,
  -- JSON: the UI's own account of its state (tab, comparison, open cards, URL).
  state TEXT NOT NULL,
  -- JSON: where it was filed from (repository, server, browser, viewport).
  metadata TEXT NOT NULL,
  screenshot BLOB,
  screenshot_type TEXT,
  resolution TEXT,
  updated INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS reports_status ON reports (status, number);
