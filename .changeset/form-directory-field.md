---
'@dxos/react-ui-form': minor
'@dxos/plugin-native': patch
'@dxos/plugin-claude': patch
---

Forms have a directory field: annotate a string with `DirectoryAnnotation`, and it is a typed path with a button that opens the folder dialog an app installs with `DirectoryPickerProvider`. The desktop app installs its system dialog. A project's "Code folder on this device" uses the field, so it can also be chosen in a Composer running under a dev server on the same machine.
