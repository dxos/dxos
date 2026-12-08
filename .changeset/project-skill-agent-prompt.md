---
'@dxos/plugin-projects': patch
'@dxos/plugin-discord': patch
---

The project skill's description tells an agent running on EDGE to skip the repo space binding and `whoami` (which does not run there; a local session keeps both), and gives the keys and inputs for making a project with tasks, so an agent in code mode no longer reads the whole skill and searches for the operations first. The Discord skill names its reply operation by its DXN once (it read `dxn:dxn:…`).
