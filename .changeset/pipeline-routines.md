---
'@dxos/plugin-script': minor
'@dxos/plugin-routine': minor
'@dxos/pipeline': minor
'@dxos/compute': minor
'@dxos/compute-runtime': patch
'@dxos/plugin-debug': patch
---

Pipelines: a routine backed by a script that the assistant builds, tests against the data its feed already holds, and the user deploys. Above the routine's form, the routine article shows a pipeline's state, the stages of its last run with their in and out counts, the items it has yet to process and the outputs it has made, with Test, Deploy and Reset in the toolbar. `@dxos/pipeline` stages and the sink report their counts through `Stage.Reporter`, which a script run writes to the trace as `pipeline.stage` events, and a trigger enabled while the dispatcher runs takes effect at once. plugin-debug adds a Follow-ups space template: an inbox and an empty task list.
