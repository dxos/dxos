---
'@dxos/plugin-script': minor
'@dxos/plugin-routine': minor
'@dxos/pipeline': minor
'@dxos/compute': minor
'@dxos/compute-runtime': patch
---

Pipelines: a routine backed by a script that the assistant builds, tests against the data its feed already holds, and the user deploys. The routine article shows a pipeline's state, the stages of its last run with their in and out counts, the run's result and its history, with Test and Deploy in the toolbar. Script runs report their `@dxos/pipeline` stages and persist their result in the trace, and a trigger enabled while the dispatcher runs takes effect at once.
