---
# multiple-changesets: a lost agent prompt in the process runtime has nothing to do with the table editor.
'@dxos/compute-runtime': patch
---

A prompt sent to an agent at the moment its last turn finishes is answered; before, the agent's process could end with the prompt accepted and never run.
