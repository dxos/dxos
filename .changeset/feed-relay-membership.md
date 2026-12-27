---
'@dxos/client-services': minor
'@dxos/plugin-inbox': minor
---

`MemoryEdgeFeeds`, the in-memory stand-in for EDGE feed sync, gives a space's feeds only to its members, and refuses what a `READER` writes to them. Breaking: `connect()` now requires a `SpaceMembership`, the client's identity and the member roles in the spaces it holds.

`TaskList.Root` takes `getAssigneeHue`, which sets the colour of each actor in the `assignee` column.

`InboxStack` in `@dxos/plugin-inbox` takes `statusAtom`, which adds a row to each card saying how far work on its message has come.

`ConversationStack.Content` in `@dxos/plugin-inbox` takes children, which follow the last message and scroll with it.

`Gantt.Legend` in `@dxos/react-ui-trace` is a tree: the arrow keys move between lanes, and closing a lane hides those beneath it in the chart too. `Gantt.Root` takes `selected`, the lane the legend marks.
