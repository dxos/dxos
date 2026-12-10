---
'@dxos/agent-code-mode': patch
'@dxos/compute': minor
'@dxos/assistant-toolkit': patch
---

Code mode's Effect dialect states the instructions of the enabled skills in its prompt while they fit a 24,000-character budget, and names only the rest. A skill resource linked by registry URI that the registry does not hold (a plugin's spec whose asset has not loaded) is no longer listed by `read` or `querySkills`, and reading it no longer fails with "Resolver is not set"; `Skill.getAvailableResourceNames` lists the readable ones.
