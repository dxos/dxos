---
'@dxos/compute': minor
'@dxos/agent-code-mode': minor
'@dxos/assistant-toolkit': minor
'@dxos/mcp-server': minor
'@dxos/echo-client': patch
---

Skills gain `resources`, named documents read on demand. Code mode's reference docs are now the resources of a Code mode skill that every turn states; a program finds documentation with `yield* search(words)`, a full-text query over skills, their resources, operations and types, and reads it with `yield* read(skill, resource?)`. `EFFECT_API` is replaced by `CodeModeSkill.API`. Ref traversal follows a map of refs, and a plugin's bundled spec is linked as the `spec` resource of its skills.
