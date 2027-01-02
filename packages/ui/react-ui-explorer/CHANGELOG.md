# @dxos/react-ui-explorer

## 0.18.0

### Minor Changes

- c620fb2: `@dxos/react-ui-explorer` now holds every explorer component: `SchemaBrowser` (was `SchemaDiagram` in plugin-explorer), `ObjectBrowser` (was `ColumnBrowser`), `ObjectNavigator`, `ObjectCard`, the graph visualizations, and the code that reads the database for them. New components: `SchemaFields` lists the fields of a schema, with each type coloured by what it is; `SchemaGraph` draws one type and the types joined to it, by refs and relations or by operations; `ObjectGraph` draws one object and the cards joined to it. `SchemaBrowser` takes a `layer` that joins the types by operations instead of relations.
  
  In Composer each space has an Ontology node beside its Explorer node. The Ontology shows the space's types, joined by relations or by operations; opening a type goes to the Explorer, which lists its objects. Every object, and both nodes, have Schema, Database and Operations companions, which replace the "Related" companion of plugin-space. The explorer's view selector no longer has an Ontology view.
  
  Canvas links keep two grid cells between parallel lanes, a node type can ask for a hover ring on its border (`ring`), and a tidy tree is centred in its extent.
  
  Breaking: the `@dxos/plugin-explorer/SchemaDiagram`, `/ColumnBrowser`, `/ForceGraph` and `/testing` entry points are removed, with the `Lattice` component; import the components and their models from `@dxos/react-ui-explorer`. `Hypercube` is renamed `ObjectNavigator`.
- 695e9c0: New package `@dxos/react-ui-explorer` provides `ObjectNavigator`, which navigates an object graph as columns of linked cards around the focused objects. The explorer article uses it as a new Navigator view. The query field now searches as you type: objects that do not match are greyed out in every view instead of disappearing, and a list of matches opens the one you pick in the ObjectNavigator view.
  
  Typography placed directly in a `Field`, outside its header, now keeps the body text colour instead of the subdued label colour, so read-only values in static form rows (and cards built from `Field`) read as values rather than as a second label. A direct `Label` keeps the subdued colour.
- 7fdf7bc: `ObjectNavigator.Root` takes `expanded`, which opens every column of neighbors around the focus instead of one on each side, so a whole connected graph shows on one page; `expandedColumns` builds the same columns outside React.
  
  The devtools services article gains an Explore view built on the ObjectNavigator: pick a service to see what it requires and what requires it, one card each, or show the whole graph starting from the services nothing else requires. In the existing graph view each service card now fills its box, so the arrows meet the card edges.
  
  `ServiceCard` accepts `classNames`.

### Patch Changes

- cc0397f: Pipelines: a routine marked by a new `pipeline` field on `Routine`, here backed by a script, that the assistant builds, tests against the data its feed already holds, and the user deploys. Under the routine's form, the routine article shows a pipeline's state and its last run as a horizontal chain of ObjectNavigator cards, source to sink, whose rows are the items processed out of the feed's total, each stage's in and out counts and the artifacts it created, and the outputs, with Test, Deploy, Reset, Run now and Enable in the toolbar. Run now takes the feed's next batch and moves its cursor even while the pipeline is switched off, through the new `Trigger.Manager.runPending`. `@dxos/pipeline` stages and the sink report their counts through `Stage.Reporter`, which a script run writes to the trace as `pipeline.stage` events with each stage's position in the chain, `Stage.created` lets a stage say what it made and `Pipeline.run` takes a `name` for its sink, and a trigger enabled while the dispatcher runs takes effect at once. plugin-debug adds a Follow-ups space template: an inbox and an empty task list. `ObjectNavigator.Root` takes `sideCardMode`, so cards outside the focus column can render in full.
- Updated dependencies [05d19a3]
- Updated dependencies [f75abf8]
- Updated dependencies [bb40afe]
- Updated dependencies [7ee0859]
- Updated dependencies [ceb9448]
- Updated dependencies [3b9147d]
- Updated dependencies [c346f6a]
- Updated dependencies [40b7d31]
- Updated dependencies [1aaee09]
- Updated dependencies [12ba949]
- Updated dependencies [a5df320]
- Updated dependencies [abddd5b]
- Updated dependencies [9419325]
- Updated dependencies [52a5292]
- Updated dependencies [96ee92a]
- Updated dependencies [b8f0a40]
- Updated dependencies [ee87f38]
- Updated dependencies [127bbe7]
- Updated dependencies [48eee56]
- Updated dependencies [a393f81]
- Updated dependencies [6f5a3c5]
- Updated dependencies [c620fb2]
- Updated dependencies [695e9c0]
- Updated dependencies [20c63ae]
- Updated dependencies [6bb46d6]
- Updated dependencies [6fe828e]
- Updated dependencies [7bdebd9]
- Updated dependencies [69f2b65]
- Updated dependencies [174b0e2]
- Updated dependencies [a7af8ed]
- Updated dependencies [39790f7]
- Updated dependencies [0471a3a]
- Updated dependencies [48c6e00]
- Updated dependencies [fedb60b]
- Updated dependencies [94efc6d]
- Updated dependencies [37c0c6c]
- Updated dependencies [7793d69]
- Updated dependencies [bd603b7]
- Updated dependencies [52312c9]
- Updated dependencies [cc0397f]
- Updated dependencies [6dc833e]
- Updated dependencies [d3c40db]
- Updated dependencies [5cb7fec]
- Updated dependencies [0e21165]
- Updated dependencies [5d9faab]
- Updated dependencies [b11bcdc]
- Updated dependencies [49790f7]
- Updated dependencies [5a43453]
- Updated dependencies [0d5f1c0]
- Updated dependencies [545ec28]
- Updated dependencies [dd603d7]
- Updated dependencies [65b8f0d]
  - @dxos/echo@0.18.0
  - @dxos/react-ui-canvas@0.18.0
  - @dxos/scene@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-form@0.18.0
  - @dxos/react-ui-graph@0.18.0
  - @dxos/schema@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/react-ui-query@0.18.0
  - @dxos/react-ui-syntax-highlighter@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/graph@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/random@0.18.0
  - @dxos/util@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0
