# @dxos/react-ui-graph

## 0.18.0

### Patch Changes

- c620fb2: `@dxos/react-ui-explorer` now holds every explorer component: `SchemaBrowser` (was `SchemaDiagram` in plugin-explorer), `ObjectBrowser` (was `ColumnBrowser`), `ObjectNavigator`, `ObjectCard`, the graph visualizations, and the code that reads the database for them. New components: `SchemaFields` lists the fields of a schema, with each type coloured by what it is; `SchemaGraph` draws one type and the types joined to it, by refs and relations or by operations; `ObjectGraph` draws one object and the cards joined to it. `SchemaBrowser` takes a `layer` that joins the types by operations instead of relations.
  
  In Composer each space has an Ontology node beside its Explorer node. The Ontology shows the space's types, joined by relations or by operations; opening a type goes to the Explorer, which lists its objects. Every object, and both nodes, have Schema, Database and Operations companions, which replace the "Related" companion of plugin-space. The explorer's view selector no longer has an Ontology view.
  
  Canvas links keep two grid cells between parallel lanes, a node type can ask for a hover ring on its border (`ring`), and a tidy tree is centred in its extent.
  
  Breaking: the `@dxos/plugin-explorer/SchemaDiagram`, `/ColumnBrowser`, `/ForceGraph` and `/testing` entry points are removed, with the `Lattice` component; import the components and their models from `@dxos/react-ui-explorer`. `Hypercube` is renamed `ObjectNavigator`.
- Updated dependencies [1aaee09]
- Updated dependencies [695e9c0]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [37c0c6c]
- Updated dependencies [bd603b7]
- Updated dependencies [d3c40db]
- Updated dependencies [b11bcdc]
- Updated dependencies [5a43453]
- Updated dependencies [0d5f1c0]
- Updated dependencies [65b8f0d]
  - @dxos/react-ui@0.18.0
  - @dxos/async@0.18.0
  - @dxos/graph@0.18.0
  - @dxos/debug@0.18.0
  - @dxos/invariant@0.18.0
  - @dxos/log@0.18.0
  - @dxos/node-std@0.18.0
  - @dxos/ui-theme@0.18.0

## 0.17.0

### Patch Changes

- c844016: The SVG graph renderer stays near 60 fps up to about 1000 nodes (previously about 500): straight edges render as `<line>`/`<polyline>` elements with drawn-in arrowheads instead of markers, and per-tick updates skip unchanged elements. Subgraph hulls follow their nodes again, and tree layouts keep their default styling when given a partial `slots` object. The explorer gains a type panel that shows or hides each object type, and its swarm view no longer draws links or opens hover cards. Opening an older message in the inbox no longer expands it briefly and folds it again; only the conversation's latest message opens.
- Updated dependencies [cb058b9]
- Updated dependencies [df16fba]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [2176f79]
- Updated dependencies [9d66bcd]
- Updated dependencies [17a9e75]
- Updated dependencies [0166448]
- Updated dependencies [f86f10e]
- Updated dependencies [80818bc]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [7da5d17]
- Updated dependencies [ca2a4a8]
- Updated dependencies [b8e76f9]
- Updated dependencies [7e07e49]
- Updated dependencies [9f2cacf]
- Updated dependencies [d00cc85]
- Updated dependencies [10b3963]
- Updated dependencies [e67aa80]
- Updated dependencies [e50d1e5]
  - @dxos/react-ui@0.17.0
  - @dxos/async@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/graph@0.17.0
  - @dxos/log@0.17.0
  - @dxos/debug@0.17.0
  - @dxos/invariant@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/async@0.16.0
  - @dxos/debug@0.16.0
  - @dxos/graph@0.16.0
  - @dxos/invariant@0.16.0
  - @dxos/log@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/ui-theme@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1e9c017]
- Updated dependencies [1b33a84]
- Updated dependencies [55bdf55]
- Updated dependencies [25af912]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
  - @dxos/react-ui@0.15.0
  - @dxos/async@0.15.0
  - @dxos/graph@0.15.0
  - @dxos/debug@0.15.0
  - @dxos/invariant@0.15.0
  - @dxos/log@0.15.0
  - @dxos/node-std@0.15.0
  - @dxos/ui-theme@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [b07f49f]
  - @dxos/react-ui@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/graph@0.14.0
  - @dxos/async@0.14.0
  - @dxos/debug@0.14.0
  - @dxos/invariant@0.14.0
  - @dxos/log@0.14.0
  - @dxos/node-std@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d2a6aad]
- Updated dependencies [7d222fc]
- Updated dependencies [1b37aa8]
- Updated dependencies [321c99f]
- Updated dependencies [49731e1]
  - @dxos/react-ui@0.13.0
  - @dxos/async@0.13.0
  - @dxos/graph@0.13.0
  - @dxos/log@0.13.0
  - @dxos/debug@0.13.0
  - @dxos/invariant@0.13.0
  - @dxos/node-std@0.13.0
  - @dxos/ui-theme@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [6a457ac]
- Updated dependencies [96f94c2]
- Updated dependencies [3c7b013]
- Updated dependencies [c020513]
- Updated dependencies [9714c75]
- Updated dependencies [2d58ea5]
- Updated dependencies [bd6ba8e]
- Updated dependencies [5262408]
- Updated dependencies [d194929]
- Updated dependencies [557e243]
- Updated dependencies [b63506b]
- Updated dependencies [6af89f4]
- Updated dependencies [d770fe7]
- Updated dependencies [ab56cfe]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [2e4c299]
- Updated dependencies [b02fe16]
- Updated dependencies [813069c]
- Updated dependencies [251f586]
- Updated dependencies [3c85350]
- Updated dependencies [098a0bb]
- Updated dependencies [ce194c0]
- Updated dependencies [818a096]
- Updated dependencies [4aa6a33]
- Updated dependencies [9d2466a]
- Updated dependencies [557e243]
- Updated dependencies [29543ca]
- Updated dependencies [08cddf6]
- Updated dependencies [a04ab6e]
- Updated dependencies [d4b4919]
- Updated dependencies [0a3e9dd]
- Updated dependencies [e2b04f6]
- Updated dependencies [306f50d]
- Updated dependencies [b7822a7]
- Updated dependencies [c8b65f3]
- Updated dependencies [9feee5e]
- Updated dependencies [f2d8a92]
- Updated dependencies [d005fd9]
- Updated dependencies [0e44f24]
- Updated dependencies [cef0a3b]
- Updated dependencies [bd06669]
- Updated dependencies [1d6f730]
- Updated dependencies [fc83abd]
- Updated dependencies [178bc6d]
- Updated dependencies [8904184]
- Updated dependencies [e680b16]
- Updated dependencies [a805212]
- Updated dependencies [6fed038]
- Updated dependencies [56276cd]
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
- Updated dependencies [32584c9]
- Updated dependencies [631df48]
- Updated dependencies [928e0b2]
- Updated dependencies [4c5b2c7]
- Updated dependencies [f9816c0]
- Updated dependencies [6fd2a5d]
- Updated dependencies [525aee0]
- Updated dependencies [f112c37]
- Updated dependencies [8048e42]
- Updated dependencies [520c34f]
- Updated dependencies [4da1052]
  - @dxos/ui-theme@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/graph@0.12.0
  - @dxos/async@0.12.0
  - @dxos/log@0.12.0
  - @dxos/debug@0.12.0
  - @dxos/node-std@0.12.0
  - @dxos/invariant@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/debug@0.11.1
- @dxos/graph@0.11.1
- @dxos/invariant@0.11.1
- @dxos/log@0.11.1
- @dxos/node-std@0.11.1
- @dxos/react-ui-mosaic@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [aea1e6e]
- Updated dependencies [e0e1a9f]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [2fe5a7a]
- Updated dependencies [d958118]
- Updated dependencies [e65432c]
- Updated dependencies [f6a01e3]
- Updated dependencies [c9651f1]
- Updated dependencies [717edc0]
- Updated dependencies [51aaffe]
- Updated dependencies [37874ce]
- Updated dependencies [848ba1b]
- Updated dependencies [55bb048]
- Updated dependencies [4df6cf3]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
  - @dxos/async@0.11.0
  - @dxos/react-ui@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/react-ui-mosaic@0.11.0
  - @dxos/graph@0.11.0
  - @dxos/debug@0.11.0
  - @dxos/invariant@0.11.0
  - @dxos/node-std@0.11.0
