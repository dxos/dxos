# @dxos/react-ui-explorer

## 0.18.0

### Minor Changes

- 695e9c0: New package `@dxos/react-ui-explorer` provides `Hypercube`, which navigates an object graph as columns of linked cards around the focused objects. The explorer article uses it as a new Hypercube view. The query field now searches as you type: objects that do not match are greyed out in every view instead of disappearing, and a list of matches opens the one you pick in the Hypercube view.
  
  Typography placed directly in a `Field`, outside its header, now keeps the body text colour instead of the subdued label colour, so read-only values in static form rows (and cards built from `Field`) read as values rather than as a second label. A direct `Label` keeps the subdued colour.
- 7fdf7bc: `Hypercube.Root` takes `expanded`, which opens every column of neighbors around the focus instead of one on each side, so a whole connected graph shows on one page; `expandedColumns` builds the same columns outside React.
  
  The devtools services article gains an Explore view built on the Hypercube: pick a service to see what it requires and what requires it, one card each, or show the whole graph starting from the services nothing else requires. In the existing graph view each service card now fills its box, so the arrows meet the card edges.
  
  `ServiceCard` accepts `classNames`.

### Patch Changes

- Updated dependencies [695e9c0]
- Updated dependencies [0471a3a]
- Updated dependencies [5cb7fec]
- Updated dependencies [b11bcdc]
- Updated dependencies [5a43453]
- Updated dependencies [0d5f1c0]
  - @dxos/react-ui@0.18.0
  - @dxos/scene@0.18.0
  - @dxos/random@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0
