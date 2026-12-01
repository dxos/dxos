---
'@dxos/edge-compute': minor
'@dxos/plugin-script': patch
---

Fix script deploy from Composer: creating a script no longer fails with `Missing key db`, and a deploy bundles against the script runtime served by the EDGE it deploys to (`<edge>/compute/script-runtime/`). `@dxos/edge-compute/bundler` exports `getScriptRuntimeUrl` to derive that URL from an EDGE URL. Breaking: `bundleFunction` from `@dxos/edge-compute/bundler` now requires a `runtimeUrl`, and keeps `node:*` and `cloudflare:*` imports external.
