---
'@dxos/react-ui-canvas': minor
'@dxos/react-ui-canvas-editor': minor
'@dxos/plugin-canvas': patch
---

The canvas tool rail splits its create tools into Shapes, Links, Draw and Content groups, each folding into a flyout of its own when the rail runs out of room; the Shapes flyout is a grid of icons, and the drawn spline is now called Smooth line. A 2D drawing can be copied to the clipboard as a PNG (Copy as image, on the actions bar), the selection or the whole view when nothing is selected, ready to paste into a chat. A shape dragged in from the rail no longer shows a pink fill while it is placed. `viewWorld` (`@dxos/react-ui-canvas`) draws a view as the diagram renderer's world objects, shared by the SVG export and the copy.
