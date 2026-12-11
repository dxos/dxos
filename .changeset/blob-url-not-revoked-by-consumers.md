---
'@dxos/react-ui-html': patch
'@dxos/plugin-file': patch
---

Images embedded in a markdown document, opened in Studio, or inlined in an email no longer break after you leave and come back. These views revoked the blob backend's shared object URL, which left every other view of that file with a dead link until the app restarted. `Html` no longer revokes the URLs its `resolveSrc` returns: the resolver owns them, and must revoke any it creates itself.
