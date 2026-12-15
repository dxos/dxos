---
'@dxos/scene': minor
'@dxos/plugin-canvas': minor
'@dxos/plugin-jmap': minor
---

The canvas editor takes an `EditorProfile` that picks its tools and actions and can show the selection's style in a floating card (`WHITEBOARD_PROFILE` is the whiteboard preset), scene styles gain `lineWidth` for lines and borders, and selection draws a ring outside the shape that keeps its own border visible. Meetings' Whiteboard tab is now a canvas under the whiteboard profile, contributed by plugin-canvas instead of plugin-tldraw, and a tldraw whiteboard already attached to a meeting still opens in tldraw. A shape or stroke tool now draws over existing shapes, a freehand stroke lands as a few fitted Bézier curves, and a resize handle keeps the aspect ratio with Shift and the centre with Alt.

Fastmail and other JMAP accounts can now sync calendars and contacts read-only, alongside mail: contacts over JMAP Contacts, and calendars over JMAP Calendars when the account offers them, otherwise over CalDAV with an optional app password on the connection.
