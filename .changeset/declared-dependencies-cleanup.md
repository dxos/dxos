---
'@dxos/echo': patch
'@dxos/plugin-calls': patch
---

A function resuming after a nested operation call now reads the objects that call created or edited, instead of sometimes seeing them stale or missing. Packages no longer install dependencies they do not use, and dependencies needed only by tests and stories are now `devDependencies`.
