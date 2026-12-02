---
'@dxos/react-ui-canvas': minor
'@dxos/react-ui-canvas-editor': minor
'@dxos/diagram': minor
'@dxos/plugin-canvas': patch
---

The canvas tool rail splits its create tools into Shapes, Links, Draw and Content groups, each folding into a flyout of its own when the rail runs out of room; the Shapes flyout is a grid of icons, a kind that names one of these groups joins it, and the drawn spline is now called Smooth line. A 2D drawing can be copied to the clipboard as a PNG (Copy as image, on the actions bar), the selection or the whole view when nothing is selected, cropped to the drawing and ready to paste into a chat. A shape dragged in from the rail no longer shows a pink fill while it is placed. `viewWorld` (`@dxos/react-ui-canvas`) draws a view as the diagram renderer's world objects, shared by the SVG export and the copy: outlined shapes (clouds, polygons, polylines, hulls) as their outlines and group instances as their parts. `toSvgFile` (`@dxos/diagram`) takes `crop` to frame the drawing alone rather than from the origin. On the lattice, a batch no longer places a shape on the cell a locked shape in it is given, dynamic placement no longer pins shapes the change did not move, and a move with no mode to place it keeps to the grid.
