---
'@dxos/react-ui-canvas': patch
---

On a lattice, a dragged hull's shapes land on whole cells and the hull is fitted round them; they used to land wherever the drag left them, off the cells and out of line with the hull. A drag of several shapes may now move one into the cell another leaves, as a move always could. A shape dragged on the lattice follows the pointer and is held only by the cell it will land on, not by the grid.
