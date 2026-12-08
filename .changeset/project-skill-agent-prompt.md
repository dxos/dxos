---
'@dxos/plugin-projects': patch
'@dxos/plugin-discord': patch
---

An agent in code mode makes a project, adds tasks to it and replies without a lookup first. The project skill's description gives `projects.create`'s result shape and `tasks.create`'s input, says to set the description as a field and to keep the project's `id` for later requests, and tells an agent running on EDGE to skip the repo space binding and `whoami` (which does not run there; a local session keeps both). The Discord skill names its reply operation once (it read `dxn:dxn:…`) and says it needs no `search`.
