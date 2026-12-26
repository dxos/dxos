---
'@dxos/plugin-brain': minor
'@dxos/app-toolkit': minor
---

Documents and outlines can be read for names and facts while people write in them, and one Insights companion shows the names, facts and pipeline runs of a document, an outline, a chat or an email in place of the Facts and Pipeline companions.

An outline row's menu opens on a press rather than on hover, and editor menus highlight the item under the pointer.

A document can turn its spelling and grammar checks on or off, each by itself, in its properties; one it leaves alone follows the user's settings.

The comment agent is now the comments agent: `AppCapabilities.CommentAgentRunner` is renamed `CommentsAgentRunner`.

The number of a numbered markdown heading is the size of its heading again.

A canvas has its zoom buttons in a floating bar at the bottom left instead of in the toolbar, whose display buttons stay at the right in a read-only scene, and the inspectors in its panel have no frame around them.

`Toolbar.Separator` is replaced by `Toolbar.Gap`, which parts two groups of items, and `Toolbar.Spacer`, which pushes what follows to the end. A gap is a short space, and a line only in a toolbar with the new `framed` prop, which draws a border around it. In `@dxos/react-ui-menu`, `MenuBuilder.separator('line')` is now `gap()` and `separator('gap')` is `spacer()`; `createLineSeparator` and `createGapSeparator` are `createGap` and `createSpacer`. In `@dxos/app-toolkit`, `makeToolbarSeparator` is `makeToolbarGap`.

A channel opened right after joining its space shows its messages once its feed has loaded, instead of staying empty.

Clients made with `TestBuilder`, `createInitializedClients` or `withMultiClientProvider` can share a `MemoryEdgeFeeds` (from `@dxos/client-services/testing`) as their `feedRelay`, so what one appends to a feed reaches the others without EDGE.
