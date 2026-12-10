---
'@dxos/pipeline': minor
'@dxos/plugin-routine': minor
---

A pipeline routine keeps its position in its feed as an `org.dxos.type.cursor` Cursor it owns (`Routine.cursor`), and every trigger passes it to the script as the `cursor` input. A script declares that input with `Source.Input` and passes it to `Source.feed(feed, { name, cursor, filter }, fn)`, which reads past the Cursor's `max`, then writes `max` and `lastTick` on success and `lastError` on failure; a run with no Cursor, such as a dry run, reads from the start and keeps no position. A position already kept in the feed's `CursorsAnnotation` moves into the Cursor on its first run. Breaking: `Source.cursor` and `Source.reset` now take the Cursor object instead of a feed and a name. Resetting a routine rewinds every trigger and only its own Cursor, and a routine may have more than one trigger.
