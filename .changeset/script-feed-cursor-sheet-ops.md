---
'@dxos/plugin-script': minor
'@dxos/plugin-sheet': patch
---

The Script skill's guidance shows a whole script over a feed and recommends its shape: read the feed from its EDGE cursor (`Feed.CursorAnnotation`), so each run adds only the items since the last, and process them with a `@dxos/pipeline` pipeline. `WriteScript` returns advice when a script over a feed does neither, and its guidance has a script resolve an app operation with `Database.resolve('dxn:<key>')`. Scripts may now import `@dxos/pipeline-email`. `AutomateScript` now adds a feed trigger, which fires once EDGE has positioned new items. The script editor highlights TypeScript but, for now, runs no type checking, so a script's imports are not marked as errors. The sheet grid now shows cells written outside the editor, and a cut keeps its cells until the paste moves them.
