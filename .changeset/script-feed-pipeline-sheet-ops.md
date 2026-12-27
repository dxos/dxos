---
'@dxos/plugin-script': minor
'@dxos/plugin-sheet': patch
---

The Script skill's guidance shows a whole script over a feed and recommends its shape: process the items with a `@dxos/pipeline` pipeline, and make a second run give the same result. `WriteScript` returns advice when a script over a feed has no pipeline, and its guidance has a script resolve an app operation with `Database.resolve('dxn:<key>')`. Scripts may now import `@dxos/pipeline-email`. The script editor highlights TypeScript but, for now, runs no type checking, so a script's imports are not marked as errors. The sheet grid now shows cells written outside the editor, and a cut keeps its cells until the paste moves them.
