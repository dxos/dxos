---
'@dxos/agent-code-mode': patch
'@dxos/agent-runtime': patch
'@dxos/assistant-toolkit': patch
'@dxos/compute': patch
'@dxos/protocols': patch
'@dxos/plugin-agent': patch
'@dxos/plugin-projects': patch
---

Code mode takes a `deadline` (and still `maxTurns`), both unset by default so an interactive Composer request is not cut off; past either, the model gets calls without tools to write its answer, so an EDGE agent retrying a failing `eval` answers before the platform kills the request. A deadline, unlike a turn count, holds across the follow-up turns a hook starts. The Skill Manager's `queryTypes` lists the skills that manage a type (`skills`), and the projects skill tells the model to use it, so a model creates a project with `projects-create` instead of building it by hand. A hook can now run on `failed-request`, when a turn fails with an error; plugin-agent uses it to tell a channel conversation that its request failed before it replied, instead of leaving it silent.
