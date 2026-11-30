# react-ui-canvas-editor — Tasks

_Resume: extrude a surface into a solid (Phase 3), then decide the open questions under "Decisions needed". Uncommitted: none. Last: free lines with the Line tool, and a surface from a line that closes, PR [dxos/dxos#14712](https://github.com/dxos/dxos/pull/14712)._

Editing a 3D solid by its parts, as SketchUp does: points, edges and surfaces that can be selected, moved, removed, added and
restored, and lines drawn to make new ones. The spec is `packages/ui/react-ui-canvas/SPEC-3D.mdl` (F-2.8, F-2.9, F-4.7, F-4.8
and decisions D-36 to D-56). A solid is an operation tree; its points, edges and faces are read from the triangles it builds
and named by where they are, so nothing about a part is stored.

## Decisions needed

1. **Restore a surface**: a dashed outline on each erased face that is clicked and filled with F (recommended), fill from a
   rim edge, redraw an edge with Line, or undo only.
2. ~~Remove an edge or a point~~ — decided: erase the faces that meet at it.
3. ~~Add a surface~~ — decided: drawing a connected triangle creates one; it is a `wire` element that is closed and flat.
4. **Lines on a face**: whether a line may end inside a face, and whether a closed loop on a face cuts a hole. Lines off a
   face are decided: Line draws them on the work plane.

## Phase 1: Select parts

A double-click opens an element; a click or a marquee then picks its points, edges and faces.

### Tasks

- [x] **Marquee selects elements in 3D** — Select, drag from empty space; Shift toggles, Alt takes away (2D shares the rule).
- [x] **Open an element to its parts** — `PartSelection` replaces the single selected face.
- [x] **Click a point, an edge or a face** of an opened element; Shift toggles.
- [x] **Marquee picks parts** wholly inside the box that face the camera.
- [x] **Drop parts the solid no longer has** after an undo or a peer's edit.
- [x] **Highlight only what is selected** — an element with parts selected is not outlined, and unselected corners
      carry no mark.
- [x] **Show the part under the pointer** — a dot, a bar or an outline on what a click would pick.
- [ ] **Leave out parts hidden behind another body** — a part that faces the camera is picked even when covered.
- [ ] **Highlight what a sweep would pick** while the box is drawn (2D has none either).

## Phase 2: Move and remove a point, an edge, a surface

Move is the `move` solid op written by the `reshape` intent; remove is the `erase` op written by the `erase` intent.

### Tasks

- [x] **Move a point, an edge or a face** with the Move gizmo — corners named by position, repeat drags fold into one op.
- [x] **Stop a drag at the last shape that can be built** — a solid that passes through itself fails to build.
- [x] **Move a face along its own normal** — with one face selected the gizmo is turned square to it.
- [x] **Remove a face** — Delete erases the selected faces; the solid stays closed and is drawn open there.
- [x] **Remove an object with every step it was built from** — Delete on an extruded, moved or erased solid used to
      remove the last step alone and draw the one before, as an undo would.
- [x] **Remove an edge** — Delete erases the two faces it lies between.
- [x] **Remove a point** — Delete erases the faces round it.
- [ ] **Move by dragging the part itself**, not only the gizmo's arrows.
- [ ] **Keep the parts marked during a drag** — they are hidden until release.
- [x] **Pick a face that leans a little from its neighbour** — a pick takes the triangle's normal, not the blended one.
- [x] **Shade an edge where two flat faces meet** — decided: leave the shading. Faces under 30 degrees apart are
      shaded as one surface; hover, selection and Debug show where one face ends.
- [ ] **Choose the fold line** — a face with a corner moved out of its plane folds along the triangulation's diagonal, a
      ridge on some faces and a valley on others.
- [ ] **Look at the wedge a drag to the limit leaves** — one side has no area and two pairs of corners share a place.
- [ ] **Make an opening follow a later edit** — an erased face is named by position, so it stays short of an edge that is
      pulled out afterwards.
- [ ] **Show an opening while the element is open with nothing selected** — it is outlined then, and the outline draws
      the hidden edges, so an erased face looks closed.
- [ ] **Erase from the menu's Delete** — only the Delete and Backspace keys in the viewport erase faces.
- [ ] **Rotate and scale parts** — only Move acts on parts.
- [x] **Find the sliver region extrude leaves** — the prism's reach past its face left a lip that broke the faces beside
      it (a moved-then-extruded cube offered 5 of 8 faces); slivers are now no part of a face, and it gives 12 points.

## Phase 3: Add and restore a surface

Undo is the only way to put an erased face back today.

### Tasks

- [ ] **Restore an erased face** — waits on decision 1; stored as a `restore` intent that takes the `erase` out of the chain.
- [x] **Add a surface** — a free line that closes on its first point, flat, is drawn filled, both sides of it.
- [ ] **Extrude a surface into a solid** — Extrude finds no face on a wire, and a solid intent over one is refused.
- [ ] **Outline a surface that is not selected** — its bar is the surface's own colour, so its edge barely shows.
- [ ] **Write the opening to STL** — export still writes the closed solid.

## Phase 4: Add lines

The Line tool scores a face between two points of its boundary, which splits the face in two. Off a face's boundary it
draws a free line click by click, a `wire` element, on the work plane.

### Tasks

- [x] **Draw a line across a face** — a stored `score` element; each part is hovered, selected and extruded by itself.
- [x] **Extrude a region** — push a corner through to chamfer it; a face a cut leaves is extruded along its own slant.
- [ ] **Select and delete a line** by itself — a score cannot be picked today.
- [ ] **Make a line an edge and its ends points** — parts do not see scores, so they cannot be selected or moved.
- [ ] **Carry lines to the solid an edit writes** — Extrude, Move and Erase leave the target's scores behind.
- [ ] **End a line inside a face**, and close a loop to cut a hole — waits on decision 4.
- [x] **Draw a line off a face** — on the work plane, snapped to the grid, to points already drawn and to bodies' corners;
      Escape or a double-click ends it, and each click is one undo step.
- [x] **Go on with a line from its end, and close it on its other end** — three lines drawn one after another make a
      triangle.
- [x] **Select, move, turn, resize and delete a free line** — a click within a few pixels of it picks it.
- [ ] **Open a free line to move its points** — a double-click on one opens nothing.
- [ ] **Draw a line off the work plane** — a point lands on the plane unless it snaps to a point or a corner above it.
- [ ] **Join two lines, and a line that meets another in its middle** — the click puts a point there and they stay apart.
- [ ] **Stand a free line's gizmo on the line** — it stands at the layout's origin until the line is moved, as a solid's does.

## Across phases

### Tasks

- [x] **Debug toggle for hidden geometry** — every triangle's edges, over the bodies.
- [ ] **Show a solid's hidden operands** under Debug — only the drawn solid's triangles show today.
- [ ] **Try all of it in Composer**, in a drilled composite, and on a rotated, scaled or imported solid.
- [ ] **Run the Playwright suite** (`scene.spec.ts`), which covers the 2D marquee the Shift change touched.
- [ ] **Measure the per-move cost** of the face outline, the parts and the self-intersection test (`pnpm perf`).
- [ ] **Land PR 14712** — on Rich's word; rewrite the changeset first.

### References

- Spec: `packages/ui/react-ui-canvas/SPEC-3D.mdl`; intents: `packages/common/scene/SPEC.mdl` (D-130, D-131).
- Stories: `ui/react-ui-canvas-editor/components/Scene3DEditor` › Marquee, Parts, MoveParts, EraseFace, Chamfer.
- Code: `src/components/Scene3DEditor/` (`parts.ts`, `reshape.ts`, `erase.ts`, `face.ts`) and
  `packages/ui/react-ui-canvas/src/three/` (`solid.ts`, `parts.ts`, `erase.ts`, `pierce.ts`).
