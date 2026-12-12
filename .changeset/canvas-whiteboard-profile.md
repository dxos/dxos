---
'@dxos/scene': minor
'@dxos/plugin-canvas': minor
---

The canvas editor takes an `EditorProfile` that lists the tools and actions it shows and can put the selection's style in a floating card (`SceneEditor.Properties`); `WHITEBOARD_PROFILE` is a whiteboard preset. Scene styles gain `lineWidth` for a line's or border's width, a text note's style hides line and frame fields, and selection draws an outline ring that keeps the shape's own border visible. Meetings' Whiteboard tab is now a canvas under the whiteboard profile, contributed by plugin-canvas instead of plugin-tldraw; a tldraw whiteboard already attached to a meeting still opens in tldraw.
