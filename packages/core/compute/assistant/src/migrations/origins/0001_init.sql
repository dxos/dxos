-- Copyright 2026 DXOS.org

-- One row per prompt queued and thread begun (a turn, a light thread, a subagent) on this device and not known to be over.
CREATE TABLE IF NOT EXISTS own_event (
  -- Id of the trajectory it is in.
  trajectory TEXT NOT NULL,
  -- Id of the prompt or of the thread.
  id TEXT NOT NULL,
  PRIMARY KEY (trajectory, id)
);
