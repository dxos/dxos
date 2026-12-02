---
'@dxos/plugin-script': minor
---

A script calls any app operation through a definition that names only its key, and the host runs the real one. The Script skill teaches a script that reads a feed from its EDGE cursor (`Feed.CursorAnnotation`), so each run adds only the items since the last, and tallies them with a `@dxos/pipeline` pipeline. Scripts may now import `effect/Stream`, `@dxos/pipeline` and `@dxos/pipeline-email`. `AutomateScript` now adds a feed trigger, which fires once EDGE has positioned new items. The script editor highlights TypeScript but no longer type-checks, so a script's imports are not marked as errors. The sheet grid now shows cells written outside the editor.
