---
'@dxos/compute': patch
'@dxos/compute-hyperformula': patch
'@dxos/plugin-script': patch
'@dxos/plugin-sheet': patch
---

A sheet formula calls a Script by the name set in its properties, such as `=ROUND(B2*FX($B$1,$C$1),2)`, with no deploy step: the script runs in the app, and the formula's arguments fill its input fields in order. Calls nested in other functions work, and a cell waiting on a call shows `…` instead of 0. Deploying a script from its toolbar no longer fails with `Compiler not initialized`, and the Forex templates fetch rates the browser can read.
