---
'@dxos/compute': minor
'@dxos/plugin-script': minor
---

A script calls any app operation through a definition that names only its key, and the host runs the real one. The Script skill's guidance shows a whole script over a feed and recommends its shape: read the feed from its EDGE cursor (`Feed.CursorAnnotation`), so each run adds only the items since the last, and process them with a `@dxos/pipeline` pipeline. `WriteScript` returns advice when a script over a feed does neither. Scripts may now import `effect/Stream`, `@dxos/pipeline` and `@dxos/pipeline-email`. `AutomateScript` now adds a feed trigger, which fires once EDGE has positioned new items. The script editor highlights TypeScript but, for now, runs no type checking, so a script's imports are not marked as errors. The sheet grid now shows cells written outside the editor.

`OperationRegistry.host` runs an operation call by its key: it finds the operation the key names and runs that definition, so its own input schema, services and permissions apply. `OperationRegistry.forward` is the `Operation.Service` that sends each call to a host as its key and input, so code such as a script holds neither the operation's definition nor its handler.
