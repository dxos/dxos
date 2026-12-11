---
'@dxos/plugin-calls': patch
'@dxos/react-ui-menu': patch
---

The call's floating toolbar draws contributed `CallsCapabilities.CallMenu` items with `@dxos/react-ui-menu`'s `MenuToolbarItem`, so every menu property (hidden, custom, text, spin, shortcut, toggle state) behaves as in other toolbars, at the size of the call's own controls.

`ActionToolbar` now leaves hidden items out entirely: `MenuToolbarItem` no longer renders a hidden `custom` action, a hidden item no longer keeps a separator or opens an empty row, and items moved to the overflow menu come back when a hidden item frees room.
