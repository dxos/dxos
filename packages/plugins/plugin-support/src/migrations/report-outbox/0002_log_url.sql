-- URL of the log dump in the issue tracker; `log_key` is its key in object storage, for a service without that route.
ALTER TABLE support_report ADD COLUMN log_url TEXT;
