-- Reports waiting to be filed as Linear issues. A row is deleted once its issue exists.
CREATE TABLE IF NOT EXISTS support_report (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  -- JSON of everything the issue is filed from, except the screenshot.
  payload TEXT NOT NULL,
  screenshot BLOB,
  screenshot_type TEXT,
  -- Keys of finished uploads, so a retry does not repeat them.
  screenshot_url TEXT,
  log_key TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  -- Earliest time (epoch ms) a delivery may claim the row; a claim moves it forward as its lease.
  available_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS support_report_available ON support_report (available_at);
