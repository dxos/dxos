# @dxos/react-ui-grid

## 0.18.0

### Patch Changes

- Updated dependencies [ac5df84]
- Updated dependencies [296efd1]
- Updated dependencies [4a8493f]
- Updated dependencies [1aaee09]
- Updated dependencies [1ae3f18]
- Updated dependencies [77f7838]
- Updated dependencies [695e9c0]
- Updated dependencies [73b5fbd]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [37c0c6c]
- Updated dependencies [b382ee0]
- Updated dependencies [bd603b7]
- Updated dependencies [b930857]
- Updated dependencies [02584ce]
- Updated dependencies [d3c40db]
- Updated dependencies [4e894d8]
- Updated dependencies [b11bcdc]
- Updated dependencies [ad06e1e]
- Updated dependencies [ac46f00]
- Updated dependencies [0d57954]
- Updated dependencies [04121a9]
- Updated dependencies [fa9d751]
- Updated dependencies [5a43453]
- Updated dependencies [5898a9c]
- Updated dependencies [0d5f1c0]
  - @dxos/protocols@0.18.0
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-editor@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/lit-grid@0.18.0
  - @dxos/display-name@0.18.0
  - @dxos/util@0.18.0
  - @dxos/ui-theme@0.18.0

## 0.17.0

### Minor Changes

- 38ebf5e: Tables and sheets show other people's selected cells and ranges. Each one is outlined in the person's member hue and tagged with their name, the same name and color their Markdown cursor shows. A selection stays on its rows when anyone sorts, filters or inserts rows, and focusing a header or a table's draft row clears yours for everyone else. Selecting a commented sheet cell opens its thread only when you move to it, not when someone else's edit shifts its row.

  `react-ui-grid` adds `GridSelectionModel`, the selection state both tables and sheets now use, with cells named by row and column id through a `GridAddressing`. `Grid.Root` takes an `awareness` channel and `Grid.Content` takes `addressing`. `useGridAwareness` creates that channel, a `@dxos/protocols/Awareness` channel on `awareness.selection.<id>` whose value is the selection's corner cells by id, and the grid shows one selection per member. The sheet's cursor and range now come from this model.

  `dx-grid` draws `remoteSelections`, and its `dx-grid-cells-select` event carries the `range` with its plane. It adds `getSelection()`, `getFocusedCell()` and `moveSelection(range, { focus })`, and `refocus(axis, delta)` now moves the selection with focus.

  In the Database section, a type that has a view (such as a table) now shows its caret before it is first expanded. A member who joins a space can now open a table from its type there.

- 22f759a: A successful invitation now reports the space or identity it joined. Breaking: `Invitation.Type` no longer includes `'multiuse'` (keep an invitation open with the `multiUse` option instead), `Identity.personalSpaceId` is removed, `CreateIdentity` no longer returns `spaceId`, and `Grid.Content` no longer accepts `mode` and `gridId`.

### Patch Changes

- Updated dependencies [cb058b9]
- Updated dependencies [a458aef]
- Updated dependencies [73ed632]
- Updated dependencies [df16fba]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [66304b6]
- Updated dependencies [500360c]
- Updated dependencies [908c301]
- Updated dependencies [d95ffc3]
- Updated dependencies [78e96da]
- Updated dependencies [5b4830e]
- Updated dependencies [f37ae92]
- Updated dependencies [2176f79]
- Updated dependencies [38ebf5e]
- Updated dependencies [9d66bcd]
- Updated dependencies [ece15ab]
- Updated dependencies [17a9e75]
- Updated dependencies [09d8716]
- Updated dependencies [0166448]
- Updated dependencies [f86f10e]
- Updated dependencies [c9c3867]
- Updated dependencies [80818bc]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [7da5d17]
- Updated dependencies [4be51c3]
- Updated dependencies [ca2a4a8]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [bdb73fb]
- Updated dependencies [39f6b21]
- Updated dependencies [a8e68c5]
- Updated dependencies [9f2cacf]
- Updated dependencies [9864a15]
- Updated dependencies [d00cc85]
- Updated dependencies [10b3963]
- Updated dependencies [e67aa80]
  - @dxos/react-ui@0.17.0
  - @dxos/protocols@0.17.0
  - @dxos/ui-editor@0.17.0
  - @dxos/react-ui-editor@0.17.0
  - @dxos/lit-grid@0.17.0
  - @dxos/util@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/display-name@0.17.0
  - @dxos/react-hooks@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/react-ui-editor@0.16.0
  - @dxos/ui-editor@0.16.0
  - @dxos/lit-grid@0.16.0
  - @dxos/react-hooks@0.16.0
  - @dxos/ui-theme@0.16.0

## 0.15.0

### Patch Changes

- 1f5491a: Every sheet gets a Charts companion that charts its ranges as bar, pie, or xy plots, saved on the sheet in a new optional `charts` field, and sheets publish their selected range through the shared `Selection` view state so companions can read and set it. A new `header` cell style gives header rows a light green look in both themes. In every grid, the focus ring and the cell editor line up with the grid lines on all four sides, and a selected range shows as a faint translucent fill with an outline instead of a solid blue block. In light mode the boot loader's mark keeps its colours at half opacity. A text crawl's line stays vertically centred when its root carries a text-size utility, so a progress meter's label lines up with its percentage.
- Updated dependencies [3b03db7]
- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1b33a84]
- Updated dependencies [1bc475e]
- Updated dependencies [55bdf55]
- Updated dependencies [098a536]
- Updated dependencies [25af912]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
  - @dxos/ui-editor@0.15.0
  - @dxos/react-ui@0.15.0
  - @dxos/react-ui-editor@0.15.0
  - @dxos/react-hooks@0.15.0
  - @dxos/lit-grid@0.15.0
  - @dxos/ui-theme@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [b07f49f]
  - @dxos/react-ui@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/react-ui-editor@0.14.0
  - @dxos/ui-editor@0.14.0
  - @dxos/lit-grid@0.14.0
  - @dxos/react-hooks@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d2a6aad]
- Updated dependencies [ab1bddf]
- Updated dependencies [7d222fc]
- Updated dependencies [7a177b9]
- Updated dependencies [1b37aa8]
- Updated dependencies [321c99f]
- Updated dependencies [3d05b7f]
- Updated dependencies [49731e1]
  - @dxos/react-ui@0.13.0
  - @dxos/ui-editor@0.13.0
  - @dxos/react-ui-editor@0.13.0
  - @dxos/react-hooks@0.13.0
  - @dxos/lit-grid@0.13.0
  - @dxos/ui-theme@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [6a457ac]
- Updated dependencies [96f94c2]
- Updated dependencies [c020513]
- Updated dependencies [9714c75]
- Updated dependencies [2d58ea5]
- Updated dependencies [bd6ba8e]
- Updated dependencies [5262408]
- Updated dependencies [d194929]
- Updated dependencies [557e243]
- Updated dependencies [cff33b7]
- Updated dependencies [b63506b]
- Updated dependencies [6af89f4]
- Updated dependencies [d770fe7]
- Updated dependencies [ab56cfe]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [2e4c299]
- Updated dependencies [4800a6f]
- Updated dependencies [1b62726]
- Updated dependencies [5b99c47]
- Updated dependencies [813069c]
- Updated dependencies [098a0bb]
- Updated dependencies [41e2750]
- Updated dependencies [818a096]
- Updated dependencies [557e243]
- Updated dependencies [29543ca]
- Updated dependencies [08cddf6]
- Updated dependencies [a04ab6e]
- Updated dependencies [d4b4919]
- Updated dependencies [ec4f4ca]
- Updated dependencies [d1a69fb]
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
- Updated dependencies [6a1ec57]
- Updated dependencies [82a9c4e]
- Updated dependencies [e3d7a8c]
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
- Updated dependencies [b2a44d6]
- Updated dependencies [77d0026]
- Updated dependencies [78433b0]
- Updated dependencies [77976e4]
- Updated dependencies [e0a9adb]
- Updated dependencies [f99a6e9]
  - @dxos/ui-theme@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/ui-editor@0.12.0
  - @dxos/react-ui-editor@0.12.0
  - @dxos/lit-grid@0.12.0
  - @dxos/react-hooks@0.12.0

## 0.11.1

### Patch Changes

- @dxos/lit-grid@0.11.1
- @dxos/react-ui-editor@0.11.1
- @dxos/ui-editor@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [e0e1a9f]
- Updated dependencies [53fde97]
- Updated dependencies [a256a87]
- Updated dependencies [bce1dbc]
- Updated dependencies [a31ef40]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [3f1fc67]
- Updated dependencies [717edc0]
- Updated dependencies [2e10525]
- Updated dependencies [2fe5a7a]
- Updated dependencies [d958118]
- Updated dependencies [e65432c]
- Updated dependencies [c9651f1]
- Updated dependencies [717edc0]
- Updated dependencies [6e4ac74]
- Updated dependencies [51aaffe]
- Updated dependencies [59a65a8]
- Updated dependencies [37874ce]
- Updated dependencies [848ba1b]
- Updated dependencies [55bb048]
- Updated dependencies [4df6cf3]
- Updated dependencies [77fff35]
- Updated dependencies [6e624bd]
- Updated dependencies [392c700]
- Updated dependencies [20153c0]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [c58ebb7]
- Updated dependencies [a1c89fa]
  - @dxos/react-ui@0.11.0
  - @dxos/react-ui-editor@0.11.0
  - @dxos/ui-editor@0.11.0
  - @dxos/util@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/lit-grid@0.11.0
