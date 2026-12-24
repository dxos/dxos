-- URL of the log dump in Linear, which replaces the image and log stores; `log_key` is no longer used.
ALTER TABLE support_report ADD COLUMN log_url TEXT;
