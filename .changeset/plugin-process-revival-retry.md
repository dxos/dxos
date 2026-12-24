---
'@dxos/plugin-host-cloudflare': patch
---

A plugin process whose revival fails retries on the next call instead of being recorded FAILED; only a failed spawn is FAILED. A FAILED process keeps its events, ends TERMINATED once terminated, and a single-turn `drain({ waitForFutureAlarms: true })` waits for future alarms.
