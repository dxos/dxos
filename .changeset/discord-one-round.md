---
'@dxos/plugin-discord': patch
---

The Discord skill's description tells an agent to do a request in one round of calls (one `eval` in code) when it knows the operations, and gives `space.getObjectLink`'s input and output. Kai on preview took seven rounds and two searches to make a project and link it (93 s); each round costs a model call and a code run.
