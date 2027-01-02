# @dxos/react-ui-slides

## 0.18.0

### Minor Changes

- 29101e4: A presentation can set a footer, drawn on every slide: a left, a center and a right part of inline slide markdown, edited beside the theme in the presentation's properties. The new `<SlideCurrentNo />` and `<SlidesTotal />` tags draw the slide's number and the number of slides, in the footer or anywhere in a slide, counting the slides that are presented. A slide's frontmatter `footer: false` leaves the footer off it; the `cover` and `end` layouts show none unless the slide says `footer: true`.
- ad06e1e: Add slide templates to presentations: a page of nested grid cells that a slide fills, picked in the layout picker and edited with guides and rulers. A markdown document's tables are now edited in place by a table editor, and a tooltip no longer opens over the menu its trigger has opened. A new markdown table is three columns by three rows of empty cells, with the caret in its first cell. The table's toolbar shows only while the focus is in the table, Backspace or Delete beside a table goes into it without deleting it, and a table that holds a suggested change is shown as its markdown so the change stays in view. On a locked canvas the radial menu shows only Copy, where it used to show every command disabled and submenus that did not open. A slide whose frontmatter says `autosize: true` shrinks its body until each region fits its cell.

### Patch Changes

- 9542326: The DXOS Deck's diagrams keep their card styles in a production build, so the cards draw with their panel, type size and spacing in the deployed app as they do on a dev server. Bold text in a slide takes the subheading color at the body's weight, so color alone marks it; the title of a flow card is unchanged.
- 48eee56: A reactive query can be marked low priority with `.options({ priority: 'low' })`. The host re-runs it outside the batch of invalidated queries, only once no batch is pending, and at most once per window proportional to what its last run cost, so a heavy view such as a trace no longer slows every other query down. Results are the same; they may lag behind writes by up to ten seconds.
  
  An autosized slide is fitted before it is painted, so redrawing it no longer flashes a frame at full size.
- Updated dependencies [5d75f5a]
- Updated dependencies [1aaee09]
- Updated dependencies [77f7838]
- Updated dependencies [695e9c0]
- Updated dependencies [73b5fbd]
- Updated dependencies [0471a3a]
- Updated dependencies [fedb60b]
- Updated dependencies [cc0397f]
- Updated dependencies [37c0c6c]
- Updated dependencies [bd603b7]
- Updated dependencies [b930857]
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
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
  - @dxos/react-ui-menu@0.18.0
  - @dxos/ui-editor@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-editor@0.18.0
  - @dxos/react-ui-grid-layout@0.18.0
  - @dxos/react-ui-syntax-highlighter@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/keys@0.18.0
  - @dxos/log@0.18.0
  - @dxos/ui-theme@0.18.0

## 0.17.0

### Minor Changes

- 120e49f: The slide dialect and its renderer are a package of their own, `@dxos/react-ui-slides`: the markdown dialect (its frontmatter, its layouts and the `<Grid>`/`<Card>`/`<List>`/`<Box>` tags), the renderer, the theme, the 16:9 canvas, and the CodeMirror extensions that highlight and complete it. An embedded object stays the host's business — the renderer takes a `renderSurface` callback and knows nothing about Surfaces or refs — so a docs page, an export path or anything else can show a slide without a database.

  What stays in `@dxos/plugin-presenter` is the presentation: `Slide.Root` and `Slide.Content` resolving refs, the deck, the gallery, the toolbars, and the plugin's own capabilities and operations. The line is what a second consumer would need rather than what happens to compile, so the deck chrome stays even though it carries no ECHO either.

  Consumers of `@dxos/plugin-presenter/SlideTheme` take `@dxos/react-ui-slides` instead; the plugin's `#markdown` subpath is gone.

  The package publishes publicly, bootstrapped on npm with `publish-all.yml` as its trusted publisher, so a consumer outside this repo can depend on it.

- 120dc6c: A slide `<Card>` takes an `icon`: a Phosphor glyph that stands with the card's title as one header, in the card's `tone`, over bullets sized for the card; the icon cards of a grid row start their bullets level. `<Grid align>` (`start`, `center`, `end`) gives a grid the height of what it holds in place of filling the slide.
- 89ad65c: Slides: `<Grid variant="flow">` joins the cards of a row with arrows, with card titles a step smaller, and a click tag (`<v-clicks>`, `<v-click>`, `<v-after>`) written straight inside a `<Grid>` reveals the grid's children in place, where before they stacked in a single cell. A `<Grid>` of icon cards keeps its rows beside a `<Box>`, a `<Cell>` or a card with no icon; a list nested in a `<List variant="flow">` card takes the card's size; and `<Box variant="title">` sets its name in Poiret One whatever font the deck picked, as `variant="brand"` does. The brain plugin's Facts panel no longer raises an unhandled rejection when the client shuts down during a read.
- 259e674: A deck's theme can color its headings apart from the accent: `heading` for the first level and `subheading` for the second and third, each falling back to the accent when unset. The presentation's theme form shows both.

### Patch Changes

- Updated dependencies [cb058b9]
- Updated dependencies [73ed632]
- Updated dependencies [df16fba]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [f37ae92]
- Updated dependencies [3aef671]
- Updated dependencies [2176f79]
- Updated dependencies [9d66bcd]
- Updated dependencies [17a9e75]
- Updated dependencies [09d8716]
- Updated dependencies [0166448]
- Updated dependencies [f86f10e]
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
- Updated dependencies [768db81]
- Updated dependencies [10b3963]
- Updated dependencies [e67aa80]
  - @dxos/react-ui@0.17.0
  - @dxos/ui-editor@0.17.0
  - @dxos/react-ui-editor@0.17.0
  - @dxos/keys@0.17.0
  - @dxos/react-ui-syntax-highlighter@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/log@0.17.0
