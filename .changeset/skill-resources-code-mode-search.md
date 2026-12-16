---
'@dxos/compute': minor
'@dxos/agent-code-mode': minor
'@dxos/assistant-toolkit': minor
'@dxos/mcp-server': minor
'@dxos/echo-client': patch
'@dxos/compute-runtime': patch
'@dxos/plugin-routine': patch
---

Skills gain `resources`, named documents read on demand. Code mode's reference docs are now the resources of a Code mode skill that every Effect-dialect turn states; there, a program finds documentation with `yield* search(words)`, a full-text query over skills, their resources, operations and types that ranks what the query names first, and reads it with `yield* read(skill, resource?)`. `EFFECT_API` is replaced by `CodeModeSkill.API`. Ref traversal follows a map of refs, and a plugin's bundled spec is linked as the `spec` resource of its skills. Code mode has `Feed` in scope, and its docs cover feeds and foreign keys. An operation whose fields are all optional is handed `{}` when invoked with no input, and a routine whose runnable is a Script runs from "Run now".
