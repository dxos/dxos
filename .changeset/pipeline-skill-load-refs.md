---
'@dxos/plugin-script': patch
---

The pipeline skill's follow-ups example loads its tasks before reading them, and the skill tells the agent to load a ref before reading it. On EDGE the script's database holds only what it asked for, so the example dropped every task and each run filed every question again.
