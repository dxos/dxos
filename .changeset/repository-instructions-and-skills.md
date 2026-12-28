---
'@dxos/plugin-assistant': minor
---

A plugin can give every chat a skill (`AssistantCapabilities.DefaultSkill`). With the Coding plugin, a chat with a working folder follows the repository there: its agent is given the repository's `AGENTS.md` and `CLAUDE.md`, and a list of the skills in `.agents/skills` and `.claude/skills`, which it reads with the "Read Repository Skill" operation.
