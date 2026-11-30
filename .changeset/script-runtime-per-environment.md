---
'@dxos/edge-compute': minor
'@dxos/plugin-script': patch
---

Fix script deploy from Composer: creating a script no longer fails with `Missing key db`, and a deploy bundles against the current script runtime for its Composer environment. Breaking: `bundleFunction` from `@dxos/edge-compute/bundler` now requires a `runtimeUrl`, and keeps `node:*` and `cloudflare:*` imports external.
