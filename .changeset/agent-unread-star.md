---
'@dxos/echo': minor
'@dxos/plugin-assistant': minor
---

The navtree shows a still amber star on a chat, or on a companion chat's subject, when its agent replied while nobody had it open, and opening the chat clears the star for everyone in the space. `FeedReadAnnotation` stores the newest `Feed.Cursor` a view has shown, `feedUnreadAtom` and `Agent.unreadAtom` compare it with the feed's newest item on any branch, and `Feed.compareCursors` orders two cursors by append order.
