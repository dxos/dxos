# @dxos/react-ui-explorer

## 0.18.0

### Minor Changes

- 695e9c0: New package `@dxos/react-ui-explorer` provides `Hypercube`, which navigates an object graph as columns of linked cards around the focused objects. The explorer article uses it as a new Hypercube view. The query field now searches as you type: objects that do not match are greyed out in every view instead of disappearing, and a list of matches opens the one you pick in the Hypercube view.
  
  Typography placed directly in a `Field`, outside its header, now keeps the body text colour instead of the subdued label colour, so read-only values in static form rows (and cards built from `Field`) read as values rather than as a second label. A direct `Label` keeps the subdued colour.
- 7fdf7bc: `Hypercube.Root` takes `expanded`, which opens every column of neighbors around the focus instead of one on each side, so a whole connected graph shows on one page; `expandedColumns` builds the same columns outside React.
  
  The devtools services article gains an Explore view built on the Hypercube: pick a service to see what it requires and what requires it, one card each, or show the whole graph starting from the services nothing else requires. In the existing graph view each service card now fills its box, so the arrows meet the card edges.
  
  `ServiceCard` accepts `classNames`.

### Patch Changes

- cc0397f: Pipelines: a routine marked by a new `pipeline` field on `Routine`, here backed by a script, that the assistant builds, tests against the data its feed already holds, and the user deploys. Under the routine's form, the routine article shows a pipeline's state and its last run as a horizontal chain of Hypercube cards, source to sink, whose rows are the items processed out of the feed's total, each stage's in and out counts and the artifacts it created, and the outputs, with Test, Deploy, Reset, Run now and Enable in the toolbar. Run now takes the feed's next batch and moves its cursor even while the pipeline is switched off, through the new `Trigger.Manager.runPending`. `@dxos/pipeline` stages and the sink report their counts through `Stage.Reporter`, which a script run writes to the trace as `pipeline.stage` events with each stage's position in the chain, `Stage.created` lets a stage say what it made and `Pipeline.run` takes a `name` for its sink, and a trigger enabled while the dispatcher runs takes effect at once. plugin-debug adds a Follow-ups space template: an inbox and an empty task list. `Hypercube.Root` takes `sideCardMode`, so cards outside the focus column can render in full.
- Updated dependencies [40b7d31]
- Updated dependencies [1aaee09]
- Updated dependencies [695e9c0]
- Updated dependencies [39790f7]
- Updated dependencies [0471a3a]
- Updated dependencies [37c0c6c]
- Updated dependencies [d3c40db]
- Updated dependencies [5cb7fec]
- Updated dependencies [b11bcdc]
- Updated dependencies [5a43453]
- Updated dependencies [0d5f1c0]
  - @dxos/scene@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/random@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0
