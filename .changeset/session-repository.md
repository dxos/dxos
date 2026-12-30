---
'@dxos/plugin-assistant': minor
---

A plugin can name a skill that every chat has until its reader turns it off (`AssistantCapabilities.DefaultSkill`). The Coding plugin uses it: a chat with a working folder follows the repository there. Its agent is given the folder's `AGENTS.md` and `CLAUDE.md` and a list of the skills in `.agents/skills` and `.claude/skills`, which it reads with the "Read Repository Skill" operation.
