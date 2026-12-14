---
'@dxos/esbuild-plugins': patch
---

`@dxos/esbuild-plugins` now declares the `assert`, `events` and `util` polyfills it resolves as dependencies, so an install that does not hoist them no longer fails to find them.
