---
'@dxos/react-ui-html': patch
'@dxos/plugin-file': patch
---

Images in markdown documents, Studio and inline email attachments no longer break after you leave and come back, because consumers stopped revoking the blob backend's shared object URL and each backend now owns, reuses and finally revokes the URLs it hands out. `Html` no longer revokes what `resolveSrc` returns, so a resolver must revoke any URL it mints itself.
