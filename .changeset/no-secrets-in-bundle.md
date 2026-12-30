---
'@dxos/echo': minor
---

`ConfigPlugin` from `@dxos/config` no longer embeds every `DX_*` variable of the shell in the bundle, where a secret among them could be read by anyone who loads the app. It embeds the variables that DXOS packages read and those named in its `env` option, and logs the names of the others that are set. **Breaking:** an app that reads another `DX_*` variable from `runtime.app.env`, including `DX_OTEL_HEADERS`, must name it in `env`. A profile config loaded by the CLI holds only the variables that DXOS packages read.
