---
'@dxos/echo': minor
'@dxos/schema': minor
---

`FeedReadAnnotation` records, on a feed, the `Feed.Cursor` of the newest item a view has shown, shared by the space. `feedHeadCursorAtom` follows the cursor of the feed's newest item on any branch, `markFeedRead` moves the marker up to it, and `feedUnreadAtom` is true while a positioned item is past the marker. A feed no view has opened is never unread. `Feed.compareCursors` in `@dxos/echo` orders two cursors by append order. `Agent.unreadAtom` in `@dxos/compute` applies it to a session's feed and to an object's companion sessions. An open chat view marks its feed read, and the navtree glyph shows a still amber star on a chat or companion subject with unread items.
