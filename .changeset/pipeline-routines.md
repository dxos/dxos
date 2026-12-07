---
'@dxos/plugin-script': minor
'@dxos/plugin-routine': minor
'@dxos/pipeline': minor
'@dxos/compute': minor
'@dxos/compute-runtime': patch
'@dxos/plugin-debug': patch
'@dxos/react-ui-explorer': patch
---

Pipelines: a routine marked by a new `pipeline` field on `Routine`, here backed by a script, that the assistant builds, tests against the data its feed already holds, and the user deploys. Under the routine's form, the routine article shows a pipeline's state and its last run as a horizontal chain of Hypercube cards, source to sink, whose rows are the items processed out of the feed's total, each stage's in and out counts and the artifacts it created, and the outputs, with Test, Deploy and Reset in the toolbar. `@dxos/pipeline` stages and the sink report their counts through `Stage.Reporter`, which a script run writes to the trace as `pipeline.stage` events, `Stage.created` lets a stage say what it made and `Pipeline.run` takes a `name` for its sink, and a trigger enabled while the dispatcher runs takes effect at once. plugin-debug adds a Follow-ups space template: an inbox and an empty task list. `Hypercube.Root` takes `sideCardMode`, so cards outside the focus column can render in full.
