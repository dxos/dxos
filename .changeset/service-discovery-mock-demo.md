---
'@dxos/echo': patch
'@dxos/plugin-file': patch
---

A code-mode `eval` row is now named after the services its code called through the service broker, then the operations it names, once it has run: a program whose work is a paid service call no longer reads as its bookkeeping operation (`Enable skills`) or as a bare `eval`. The label travels on the result as the new optional `ToolResult.displayName`, which `ToolWidget` prefers over the call's own label.

`createFromSource` now files the new File in the space's collections through `SpaceOperation.AddObject`, as an upload does, so a file an agent saves shows up under Collections instead of only in the database.
