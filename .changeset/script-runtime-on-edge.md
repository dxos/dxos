---
'@dxos/edge-compute': minor
'@dxos/plugin-script': patch
---

Fix script deploy from Composer: a deploy bundles against the script runtime served by the EDGE it deploys to (`<edge>/compute/script-runtime/`). `@dxos/edge-compute/bundler` exports `getScriptRuntimeUrl` to derive that URL from an EDGE URL, and `@dxos/edge-compute/script-runtime` exports the runtime's module list (`SCRIPT_RUNTIME_PACKAGES`) and `getMissingScriptRuntimeDependencies`, which checks that the building package declares every runtime package, and `@dxos/edge-compute/native` exports its builder (`buildScriptRuntime`). Breaking: `bundleFunction` from `@dxos/edge-compute/bundler` now requires a `runtimeUrl`, and keeps `node:*` and `cloudflare:*` imports external.
