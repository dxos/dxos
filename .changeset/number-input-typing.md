---
'@dxos/react-ui': patch
---

`NumberInput` no longer loses or reorders digits when its owner gives back a value for an earlier key. The fix is in this repository's patch of `@zag-js/number-input`, which apps that install the package from npm do not get.
