---
'@dxos/assistant-toolkit': minor
---

The Skill Manager can create skills. `createSkill` makes a skill in the space from a name, a description and markdown instructions, files it where the app files new skills, and enables it in the current conversation. A key that a registry or space skill already has is refused; without a key, one is derived under `user.skill.`. `updateSkill` appends to (`append`) or replaces (`instructions`) a space skill's instructions, so preferences can be recorded over time. A plugin's skill cannot be changed.
