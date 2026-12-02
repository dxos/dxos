---
'@dxos/echo': minor
---

Scripts can keep their place in a feed with `Feed.LocalCursorAnnotation` and run any app operation by its DXN through `Database.resolve`, so a script can read only the mail since its last run and write a sheet through its operations. The sheet grid now shows cells written outside the editor.
