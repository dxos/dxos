---
'@dxos/react-ui-canvas-editor': minor
---

The 3D editor has a Line tool: a line drawn across a face splits it into faces that Extrude pushes or pulls on their own, so pushing a corner through chamfers it, and a face a cut leaves is extruded along its own slant. With Select, a drag over empty space sweeps a marquee that selects the elements under it, as in 2D: Shift toggles them and Alt takes them away, in 2D too, where Shift used to add. A double-click opens a plain element to its parts: a click then picks the point, edge or face under it, and a marquee picks those wholly inside the box that face the camera. With Move, the gizmo stands on the selected parts and moves their corners, which reshapes the element: an edge moved across its length tilts the two faces on it, and a face with one corner moved out of its plane folds in two. An element that an undo or a peer removes is no longer selected, and a solid that was moved keeps its place when another solid is built from it.

Solids have a fourth operation, `move` (`target`, `vertices`, `by`), written by the new `reshape` layout intent; `reshapedId` tells which element a reshape writes. The viewport contract's `face` and `onFaceChange` (`FaceSelection`) are now `parts` and `onPartsChange` (`PartSelection`), and `SceneRenderer3D.selectFace` is `selectParts`; `SceneRenderer3D.attachHandle` stands a move gizmo free of any item.
