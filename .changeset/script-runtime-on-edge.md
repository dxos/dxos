---
'@dxos/edge-compute': minor
'@dxos/plugin-script': patch
---

Fix script deploy from Composer: a deploy bundles against the script runtime served by the EDGE it deploys to (`<edge>/compute/script-runtime/`). The Data Generator template now uses `@dxos/compute/Operation` instead of the removed `dxos:functions` API, so it deploys again. `@dxos/edge-compute/bundler` exports `getScriptRuntimeUrl`, which derives that URL from an EDGE URL. `@dxos/edge-compute/script-runtime` exports the runtime's module list (`SCRIPT_RUNTIME_PACKAGES`) and `getMissingScriptRuntimeDependencies`, which checks that the package building the runtime declares every runtime package; `@dxos/edge-compute/native` exports the builder, `buildScriptRuntime`.

Breaking: script deploy from Composer needs an EDGE whose compute-service serves `/compute/script-runtime/` (dxos/edge#1598). Against an older EDGE it fails at bundling, so update EDGE first. `bundleFunction` from `@dxos/edge-compute/bundler` now requires a `runtimeUrl`, and keeps `node:*` and `cloudflare:*` imports external.
