-- Reports were renamed issues; the tables follow so the SQL reads as the code does.
ALTER TABLE reports RENAME TO issues;
ALTER TABLE comments RENAME COLUMN report TO issue;
DROP INDEX IF EXISTS reports_status;
CREATE INDEX IF NOT EXISTS issues_status ON issues (status, number);
DROP INDEX IF EXISTS comments_report;
CREATE INDEX IF NOT EXISTS comments_issue ON comments (issue, id);
