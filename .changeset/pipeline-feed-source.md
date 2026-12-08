---
'@dxos/pipeline': minor
'@dxos/plugin-routine': minor
---

`Source.feed` runs a pipeline over the items of a feed past its own named position, given the feed or a query that finds it (`Query.type(Mailbox).reference('feed')`), and `Pipeline.run`'s `sink` is optional; stages report each item they handle, and a pipeline routine's new Items tab shows one card per item with how it went through each stage. Scripts can import `@dxos/echo-memory` and are given the services their operation declares, and the Support pipeline skill builds a support inbox's pipeline a stage at a time.
