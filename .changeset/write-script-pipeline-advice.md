---
'@dxos/plugin-script': patch
---

WriteScript's advice now flags a pipeline whose per-item work sits in `Pipeline.run`'s sink with no stage before it, and one that streams a whole-feed `Feed.query` read into per-item work instead of reading through `Source.feed`.
