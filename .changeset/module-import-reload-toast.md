---
'@dxos/app-framework': minor
'@dxos/plugin-deck': patch
---

Dynamic imports made by the app framework (lazy modules, lazy plugins, remote plugin chunks) now fail with a typed `ModuleImportError` and are reported on the new `ModuleImport` channel instead of auto-disabling the plugin; the deck shows a toast that offers to reload the app.
