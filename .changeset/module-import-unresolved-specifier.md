---
'@dxos/app-framework': patch
---

`ModuleImport` no longer treats an unresolved bare specifier (code built against an export the host no longer provides, such as an outdated remote plugin) as a stale chunk. These errors are not reported (`ModuleImport.load` fails with the new `UnresolvedSpecifierError`), so the app shows the plugin-failure toast, which links to the plugin registry, in place of a reload prompt that a reload cannot fix. `ModuleImport.isUnresolvedSpecifier` is new.
