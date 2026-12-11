---
'@dxos/plugin-calls': patch
'@dxos/plugin-meeting': patch
---

The call's floating toolbar draws contributed `CallsCapabilities.CallMenu` items with `@dxos/react-ui-menu`'s `MenuToolbarItem`, so every menu property (hidden, custom, text, spin, shortcut, toggle state) behaves as in other toolbars. plugin-meeting's transcription item is a `toggle`, so it shows on while transcribing.
