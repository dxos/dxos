---
'@dxos/compute-hyperformula': patch
'@dxos/plugin-sheet': patch
---

A sheet keeps its formulas through a copy-paste or a cut-paste when the engine reloads. A copy-paste stores each pasted formula with its references shifted, not the number it computed, and leaves formulas that refer to the pasted cells alone. A cut-paste rewrites the stored formulas that refer to the cut cells, as the engine already did. `ComputeGraph.mapFormulaFromNative` maps a formula from the engine back to the form it was written in.
