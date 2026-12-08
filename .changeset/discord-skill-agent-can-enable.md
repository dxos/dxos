---
'@dxos/plugin-discord': patch
---

An agent may enable the Discord skill, so `search` lists its operations before it is enabled and `enable-skills` no longer rejects it. A Discord agent asked to DM someone now finds `discord.sendDirectMessage` in one search instead of searching repeatedly and reading the skill.
