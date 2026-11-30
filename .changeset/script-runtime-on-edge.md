---
'@dxos/edge-compute': minor
'@dxos/plugin-script': patch
---

Fix script deploy from Composer: creating a script no longer fails with `Missing key db`, and a deploy bundles against the script runtime served by the EDGE it deploys to (`<edge>/compute/script-runtime/`). New `@dxos/edge-compute/script-runtime` exports `SCRIPT_RUNTIME_PACKAGES` and `buildScriptRuntime` for EDGE to build that runtime, and `@dxos/edge-compute/bundler` exports `getScriptRuntimeUrl`. Breaking: `bundleFunction` from `@dxos/edge-compute/bundler` now requires a `runtimeUrl`, and keeps `node:*` and `cloudflare:*` imports external.
