---
'@dxos/plugin-discord': patch
---

The Discord skill asks an agent to finish a request in as few rounds of calls as it can (one `eval` in code mode) and gives `space.getObjectLink`'s input and output, so a request such as making a project and replying with its link takes fewer model calls.
