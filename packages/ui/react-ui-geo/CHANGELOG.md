# @dxos/react-ui-geo

## 0.18.0

### Patch Changes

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
  - @dxos/react-ui@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/debug@0.18.0
  - @dxos/log@0.18.0
  - @dxos/node-std@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Patch Changes

- 0590c11: New Demo space template: sixteen chess games at every stage, a world map of every Cloudflare data centre with a globe tour from Los Angeles to Sydney, a voxel creeper, a voxel town, and a spacetime scene of three race cars and a fire truck. `@dxos/plugin-spacetime` is now public, with a `SpacetimePresets` entry that builds a preset model (fire truck, race car, taxi) as a stored mesh. A game now has an optional `description`, which chess keeps set to the current FEN so tables and cards show each position; chess cards draw their board full width again, and the move list drops its focus ring. A map's `coordinates` are its globe tour route; the globe gets a light street-map palette, small dark-blue markers, a red tour route and a margin at rest, and flat-map pins shrink to 60%. The DXOS Architecture template's metrics sheet gains a pie of the busiest plugins' PR share. Refs to the same object from different clients in one page no longer share a cached atom, so each client resolves a ref through its own database (previously every client's editor bound to whichever client loaded the object first). Replicated comments now show up on every peer: the editor retries an anchor whose cursor cites edits not yet received, and comment sync re-reads anchors when a thread arrives after its anchor. Many clients editing one document replicate much faster: sync no longer rebuilds Automerge changes on every message to check a peer's initial heads (patched `@automerge/automerge-repo`), and a query from objects to typed relations on them (`select(...).targetOf(Type)`, as comment threads use) re-runs only when those objects, relations of that type, or the relations' endpoints change, rather than on every write in the space. A masonry grid now has the same gap on all four sides: inside a padded `Masonry.Content` it adds the gap above and below as well as at the sides, and a non-scrolling grid (`scroll={false}`) adds none, leaving the perimeter to its host. Padding of `p-3` is now the equivalent `p-trim-md` token. A toolbar now insets both ends by the same gap, whether the edge item is a labelled control or an icon-only button, plugin-theme registers the menu translations so the overflow button reads "More", and a project's pipeline toggle reads "Hide pipeline" while the chart is shown.
- f449b2c: `loadTopology('50m')` and `loadTopology('10m')` now fetch the topology from `@dxos/react-ui-geo/data/raw/*.json` instead of importing a bundled module, so the package's `dist/` no longer carries 9 MB of map data. Consumers need a bundler that resolves `?url` imports, such as Vite. `loadTopology('110m')` is unchanged.
- Updated dependencies [cb058b9]
- Updated dependencies [df16fba]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [2176f79]
- Updated dependencies [9d66bcd]
- Updated dependencies [b15e5c3]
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
- Updated dependencies [8a66e4e]
- Updated dependencies [d00cc85]
- Updated dependencies [10b3963]
- Updated dependencies [1a0fff1]
- Updated dependencies [e67aa80]
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/log@0.17.0
  - @dxos/react-hooks@0.17.0
  - @dxos/debug@0.17.0
  - @dxos/node-std@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [dc7785a]
- Updated dependencies [2f76f26]
  - @dxos/react-ui@0.16.0
  - @dxos/debug@0.16.0
  - @dxos/log@0.16.0
  - @dxos/node-std@0.16.0
  - @dxos/react-hooks@0.16.0
  - @dxos/ui-theme@0.16.0
  - @dxos/ui-types@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [3d151fc]
- Updated dependencies [ab27b41]
- Updated dependencies [0d81167]
- Updated dependencies [71fc002]
- Updated dependencies [1b33a84]
- Updated dependencies [55bdf55]
- Updated dependencies [25af912]
- Updated dependencies [8190cc5]
- Updated dependencies [60ef4ec]
  - @dxos/react-ui@0.15.0
  - @dxos/react-hooks@0.15.0
  - @dxos/debug@0.15.0
  - @dxos/log@0.15.0
  - @dxos/node-std@0.15.0
  - @dxos/ui-theme@0.15.0
  - @dxos/ui-types@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [fd09131]
- Updated dependencies [508be04]
- Updated dependencies [347546a]
- Updated dependencies [b07f49f]
  - @dxos/react-ui@0.14.0
  - @dxos/ui-theme@0.14.0
  - @dxos/debug@0.14.0
  - @dxos/log@0.14.0
  - @dxos/node-std@0.14.0
  - @dxos/react-hooks@0.14.0
  - @dxos/ui-types@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d2a6aad]
- Updated dependencies [7d222fc]
- Updated dependencies [1b37aa8]
- Updated dependencies [321c99f]
- Updated dependencies [49731e1]
  - @dxos/react-ui@0.13.0
  - @dxos/log@0.13.0
  - @dxos/react-hooks@0.13.0
  - @dxos/debug@0.13.0
  - @dxos/node-std@0.13.0
  - @dxos/ui-theme@0.13.0
  - @dxos/ui-types@0.13.0

## 0.12.0

### Minor Changes

- 042fcd3: `LoadPlugin` accepts `enable: false` to load a plugin without turning it on, and the chat's plugin prompt now leaves an agent-built plugin off until it is enabled in Plugins; a plugin loaded after startup opens its detail page without a reload. Coding (Dev) contributes a Composer Plugin project template with one parent task over four subtasks, in which an agent builds a World Clock plugin. plugin-map adds a `MapRole.World` surface that draws a plain world map in the projection and `contain`/`cover` fit its data names, and `@dxos/react-ui-geo` adds the `equirectangular` projection. Assigning a task to the agent now hands over its subtasks too. `TaskList.Viewport` takes an optional `rows` prop that caps it at a whole number of rows, the chat's activity line truncates instead of wrapping, and `@dxos/react-ui-experimental` adds a `Countdown` film-leader component.
- 2e61532: `@dxos/react-ui-geo` adds a `WorldMap` component: markers with the selected one highlighted, and a toggle between the flat equirectangular map and a globe that turns about its axis to the selection. `flyTo` takes `path: 'axis'` and `msPerRadian`, point styles take a `selected` layer, and the `data` subpath exports `timezones`, the position of each IANA zone's principal city. plugin-map's `MapRole.World` role now takes `markers`, a `subject` and a `view`, and highlights the marker selected under the subject's URI. The Composer Plugin template's World Clock places each clock on the map and selects it on click.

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
- Updated dependencies [b63506b]
- Updated dependencies [6af89f4]
- Updated dependencies [d770fe7]
- Updated dependencies [ab56cfe]
- Updated dependencies [7ec1738]
- Updated dependencies [df295b2]
- Updated dependencies [2e4c299]
- Updated dependencies [813069c]
- Updated dependencies [098a0bb]
- Updated dependencies [818a096]
- Updated dependencies [4aa6a33]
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
- Updated dependencies [77d0026]
- Updated dependencies [4da1052]
  - @dxos/ui-theme@0.12.0
  - @dxos/react-ui@0.12.0
  - @dxos/log@0.12.0
  - @dxos/debug@0.12.0
  - @dxos/react-hooks@0.12.0
  - @dxos/node-std@0.12.0

## 0.11.1

### Patch Changes

- @dxos/async@0.11.1
- @dxos/debug@0.11.1
- @dxos/log@0.11.1
- @dxos/node-std@0.11.1
- @dxos/util@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [aea1e6e]
- Updated dependencies [e0e1a9f]
- Updated dependencies [ed992c2]
- Updated dependencies [ed992c2]
- Updated dependencies [3f1fc67]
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
  - @dxos/util@0.11.0
  - @dxos/ui-theme@0.11.0
  - @dxos/log@0.11.0
  - @dxos/debug@0.11.0
  - @dxos/node-std@0.11.0
