---
'@dxos/agent-code-mode': patch
'@dxos/assistant-toolkit': patch
---

In code mode, `print(Type)` prints a type's DXN and fields instead of its schema record, and the prompt says that `Filter.typename` and `Type.toJsonSchema` do not exist. The Skill Manager's `search` ranks a type first when the query is its name, and counts a type's name as an operation's name counts.
