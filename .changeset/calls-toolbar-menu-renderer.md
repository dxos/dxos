---
'@dxos/plugin-calls': patch
'@dxos/react-ui-menu': patch
---

The call's floating toolbar draws contributed `CallsCapabilities.CallMenu` items with `@dxos/react-ui-menu`'s `MenuToolbarItem`, so every menu property (hidden, custom, text, spin, shortcut, toggle state) behaves as in other toolbars. In `@dxos/react-ui-menu`, `MenuToolbarItem` no longer renders a hidden `custom` action, and `ActionToolbar` leaves hidden items out of its layout, so they no longer keep a separator or open an empty row.
