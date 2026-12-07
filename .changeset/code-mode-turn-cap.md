---
'@dxos/agent-code-mode': patch
'@dxos/agent-runtime': patch
'@dxos/assistant-toolkit': patch
'@dxos/compute': patch
'@dxos/protocols': patch
'@dxos/plugin-agent': patch
'@dxos/plugin-projects': patch
---

Past `maxTurns` (still unset by default), code mode gives the model calls without tools to write its answer, instead of ending the request on a fixed notice. The Skill Manager's `queryTypes` lists the skills that manage a type (`skills`), and the projects skill tells the model to use it, so a model creates a project with `projects-create` instead of building it by hand. A hook can now run on `failed-request`, when a turn fails with an error; plugin-agent uses it to tell a channel conversation that its request failed before it replied, instead of leaving it silent.
