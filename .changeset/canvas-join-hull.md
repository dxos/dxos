---
'@dxos/react-ui-canvas': minor
'@dxos/plugin-canvas': patch
---

A shape dragged onto a hull joins it, and one dragged out past its border leaves it; on a lattice a shape dropped onto a taken cell lands on the nearest free cell and the border grows round it. The 2D editor adds Add to hull and Remove from hull commands, and a shape stays selected when it joins a hull. Links keep their lattice routes for the whole of a move, stretched to the shapes in flight, and a drag held near the canvas's edge pans the canvas. The DSL tab prints shapes drawn by hand (`adoptDrawn`), so a new drawing is no longer empty there, and Rebuild replaces them rather than adding copies; its toolbar follows the drawing's attention instead of staying dimmed, and Rebuild is offered before any edit.
