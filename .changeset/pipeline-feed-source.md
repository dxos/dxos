---
'@dxos/pipeline': minor
---

`Source.feed` runs a pipeline over the items of a feed past its own named position, given the feed or a query that finds it (`Query.type(Mailbox).reference('feed')`), and `Pipeline.run`'s `sink` is optional. Stages report each item they handle with `Stage.report`, so a run's trace says how each item went through each stage.
