# plugin-presenter — Tasks

Design: [DESIGN.md](./DESIGN.md).

## Phase 0: Design

- [x] **Reorganize `src/components`** — one folder and story per component.
- [x] **Agree the design** — Q1–Q7 decided (DESIGN.md decisions log).
- [x] **Settle the slide DSL** — strict Slidev-compatible subset (Q8).
- [x] **Approve DESIGN.md** — approved 2026-10-22.
- [x] **Review [PLAN-PHASE-1.md](./PLAN-PHASE-1.md)** and pick an execution mode.
- [ ] **Register the project** — blocked: Composer MCP server needs `/mcp` authorization.

## Phase 1: Presentation type + runtime

- [x] **`Presentation` schema** — `org.dxos.type.presentation@0.1.0`, `sections: Ref[]`; create action.
- [x] **App graph** — folder node, one child per section, drag-reorder writes `sections`.
- [x] **"Add to presentation"** picker — link object or add owned `Text`.
- [x] **`Deck` runtime** — `slideSourcesAtom` / `usePresentationDeck` → `SlideSource[]` (`text | object | pending`;
      deleted targets omitted). The document preview stays on `DocumentArticle` → `RevealPlayer` until Phase 3.
- [x] **`PresentationArticle` + `SlideFrame`** — replaces `CollectionArticle`; `DocumentArticle` (preview
      companion) and `SlideArticle` (markdown slide surface) remain; `SlideEditorArticle` edits owned slides.
- [x] **Fullscreen toggle, toolbar + overlay pager, focus-scoped keys**.
- [x] **Slide index view state** — `presenter-slide` aspect, `local` backend.
- [x] **Delete** `PresenterContext`, `StartButton`, `Layout`, `CollectionArticle`, `presentCollections`.
- [x] **Demo presentation story** — `plugins/plugin-presenter/stories/Demo` (`src/stories/Demo.stories.tsx`) (plan Task 10), 10 slides, every layout.
- [x] **Verify in the running app** — 10/11 steps passed. The failure (a new Presentation was not filed into
      Collections, so it was invisible in the navtree) is fixed by tagging it `Collection.ItemTag`. Cosmetic
      findings fixed in the same wave: typename label for unnamed decks, picker labels and tooltip, owned slides
      offering both Remove and Delete, the slide editor's tiny preview.

### Phase 1 follow-ups

- [x] Picker and navtree use the same fallback label for unnamed objects (`object-name.placeholder`).
- [ ] Slide editor preview text is small in a narrow plank: the preview is a faithful 16:9 thumbnail of the 2560-wide slide canvas, so text scales with plank width. Revisit with Phase 3 layouts (e.g. a zoom control or a larger preview mode).
- [x] Keys (`f`, arrows) handled on the whole deck panel, so they keep working after a toolbar or status-bar click.
- [ ] Add index-clamp tests for `addSlide` / `link` / `move`, and verify `move`'s `Ref.fromURI` resolves in a live db.
- [ ] Unit-check that `schema.ts` lists `Presentation` and the create entry id equals the typename.
- [ ] Key duplicate links as `${id}:${index}` at render if duplicates become reachable.
- [ ] Reuse the real lazy `SlideArticle` in the `SlideRenderer` Object story instead of a story-local surface.
- [ ] Assert the fallback → surface transition in a gated-surface story.
- [ ] Focus the shell on mount or pager click. ~~Shift+F is not handled.~~ (`Deck` handles `F`.)
- [ ] Add-slide button as a Toolbar item (roving focus); `SlideEditorArticle` ignores `attendableId`.
- [ ] `Presentation.addSlide` / `link` / `remove` / `move`: the `Obj.update` callback parameter shadows `presentation`.
- [ ] `toSlideSources`: drop the raw-uri fallback when `EID.tryParse` fails, or test the case.
- [ ] Test a `pending` source turning into `text`/`object` once its target loads.
- [ ] `SlideRenderer` defaults `attendableId` to `object.id`; pass the deck's real attendable id.
- [ ] `TitleSlide` uses literal sizes (`text-8xl`, `size-48`); derive from the frame.
- [ ] ArrowUp/ArrowDown jump to first/last (carried from the legacy pager, never requested); reconsider.
- [ ] `Panel.Header` + `Toolbar.Root` stand in for a `Panel.Toolbar` that does not exist; adopt one if it lands.
- [ ] `Button.Root iconOnly` stands in for `IconButton` (not exported where needed); switch when available.
- [x] Opening an owned slide warned "equally specific URL bindings address one node": plugin-space's
      `collections` extension no longer binds the `object` key, so `objects` alone addresses every depth.
- [ ] Teach `resolveCollectionObjectPath` about container-annotated objects so slide deep links resolve.
- [ ] Navtree connector rebuilds children on every owned-slide keystroke; derive a heading-only atom.
- [ ] Tighten the "no settings module" test (checks a substring).

## Phase 2: Pager primitive

- [ ] **`@dxos/react-ui` `Pager`** composite; presenter adopts it.
- [ ] **Reconcile** — `Carousel` triggers adopt pager styles; autocue `TakeStory` uses `Pager`.

## Phase 3: Markdown renderer

- [x] **Embedded surfaces** — `<Surface ref="echo:///<id>" role="slide" />` inside a slide (any slot), with the linked-section fallback chain; story `plugins/plugin-presenter/components/SlideRenderer` → `EmbeddedSurface` (text + a live object in `two-cols`); missing, malformed and never-existed refs settle on the placeholder.
- [x] **DXOS frontmatter extension** — `backgroundVideo` (loop, muted, autoplay), `backgroundOpacity`, `backgroundPosition`; convert `testing/deck.md` and `testing/2025-05-20-effect.md` from reveal syntax.
- [x] **unified pipeline** → React for the Slidev subset; layouts, `::slot::`, `<v-click*>`, notes.
- [x] **Evaluate `@slidev/parser`** for the preview `---` split — rejected (Node-targeted, not in the repo); the splitter is owned in `src/markdown`.
- [x] **Migrate** reveal syntax in test decks; reveal.js deleted (no setting).
- [x] **Print stylesheet** — `Deck/print.css`, imported by `Deck`; scoped by `html[data-printing-deck]`, prints every slide.
- [x] **Object image embeds** — `![label](echo:///<id>)` renders the object like `<Surface ref>`, keeping main's reveal-era syntax (#14152) and plugin-debug's presenter sample working.
- [x] **Themes** — `default`, `light`, `dark`, `serif` via `--slide-*` variables; `theme:` headmatter, Presentation `theme` setting with color/font overrides; story `plugins/plugin-presenter/components/SlideTheme`.
- [x] **Slide grid** — the Presentation article shows every slide as a thumbnail (`SlideGallery`, react-ui-list `Listbox` tiles in a `Viewport`), no pager; drag a thumbnail to reorder sections, double-click to present from it (D-51).
- [ ] Theme-driven Tailwind utilities for plugin-contributed themes (a `SlideTheme` capability) if a second source of themes appears.
- [ ] `class:` frontmatter only works with Tailwind utilities that are already generated (the markdown is not scanned); consider a safelist.
- [ ] Known deck conversion losses: per-colour tints behind the ECHO/HALO/MESH/EDGE images (needs a tint layer separate from `backgroundOpacity`), fixed image heights, and the dropped hidden FADE slide.
- [ ] **Print/export operation**: an operation that prints a document or presentation to PDF (uses the print stylesheet; Save as PDF). Browser print already prints the whole deck from the focused deck. (User TODO, 2026-10-22.)
- [ ] **Print async content**: the print container mounts at `beforeprint`, so Prism grammars, embedded surfaces and images can print blank; pre-mount and await the container (e.g. in the print/export operation) before opening the print dialog.

## Phase 4: Slide surfaces

- [ ] **Sheet, canvas, tldraw, outline** `role=slide` surfaces.
- [ ] **Fallback chain** — `Slide` → `Section` → `CardContent` → title slide.
- [ ] **Surface-lookup helper** + picker filter toggle.

## Phase 5: Assistant skill

- [x] **`PresenterSkill`** on `Presentation` — `CreatePresentation`, `AddSection`, `ListLayouts`, `PresentObject`; handler tests in `src/operations/presenter-skill.test.ts` (`PresentObject` is untested: it needs the deck's capabilities).
- [ ] **Eval** with memoized fixtures.

## Phase 6: Slide editor

- [x] **Toolbar** — `EditorToolbar` formatting; layout picker (writes `layout:`); insert click step, column break, object, background, notes; view controls.
- [x] **Preview modes** — vertical split (editor above, slide below) and companion; mode and split position in view state. (Replaced 2026-12-04 by markdown or slide.)
- [x] **Editor → preview** — cursor inside a click group reveals up to its step; the cursor's slot is outlined.
- [x] **Preview → editor** — rendered elements carry `data-source` ranges from mdast positions; a click selects the source.
- [x] **Present from here** and previous/next slide from the editor.
- [x] Stories with play tests for typing, layout, insert, cursor step and preview click (`containers/SlideEditorArticle`).
- [ ] Stories for the companion mode, background and object insert; spec QA entries.
- [x] Layout picker on a tiled `Listbox` (react-ui `Listbox` gained `tiles`).
- [x] **DSL highlighting** — `slideTokens` (frontmatter, keys, `::slot::`, click/`Surface` tags and attributes, object embeds, notes) and the `slideHighlight` CodeMirror extension.

- [x] **Reconcile the toolbars** (user TODO, 2026-10-23): editing actions such as "start next column" and "insert object" belong in the formatting toolbar, not the slide toolbar; keep only slide-level controls (layout, background, notes, view) separate. Done: reveal, column break and insert object extend `Editor.Toolbar`'s insert group (`useSlideInsertActions`).
- [x] **Extending another component's toolbar** (user TODO, 2026-10-23): design a generic way for a consumer to add items to a toolbar it does not own (here, slide actions in `react-ui-editor`'s `EditorToolbar`). Starting points: `EditorToolbar`'s `customActions` atom (menu actions only, no custom React items such as pickers) and app-graph toolbar actions (`graphActions` with `isToolbarAction`, as MarkdownArticle uses). Draft design and prototype: `react-ui-menu/docs/TOOLBAR.md`, `ui/react-ui-menu/ActionToolbar` stories (zones, rows, named groups, overflow menu).
- [x] **SlideToolbar on the toolbar builder** (user TODO, 2026-10-23): `SlideToolbar` hand-assembles `Toolbar.Root` children instead of using `MenuBuilder` + `ActionToolbar`; migrate it as part of the toolbar-mechanism review (`react-ui-menu/docs/TOOLBAR.md`).

## Phase 7: Grid editor

Design: `.agents/superpowers/specs/2026-12-02-slide-grid-editor-design.md`. The component was `@dxos/react-ui-slides` `GridEditor`.

_Removed 2026-12-03 (user): `GridEditor`, its cell editors and `grid-edit.ts` are deleted; `SlideEditor` and `TemplateEditor` replace them (Phases 8 and 9). The `<Grid>` markup, its parser and writer (`grid.ts`, `grid-indent.ts`) and its track lists stay. The ticked items below record what the editor did; its open items are closed with it._

- [x] **Model and markup** — `<Grid cols rows>` with counts or track lists (`2fr 1fr auto 640px`), a grid nested in a cell, spans kept; parse, serialize and edits in `src/markdown/grid.ts` and `grid-edit.ts`, with unit tests.
- [x] **`GridEditor`** — select, split into n even columns or rows, drag a boundary, make even, size to fit, remove; markdown and image cell editors; the markup edited both ways.
- [x] **Undo and redo** — one history across cells and tracks (toolbar, Cmd/Ctrl-Z in the grid); a drag and a run of typing are one step each.
- [x] **Keyboard** — arrow keys move between cells, Enter goes into a cell's editor, Escape returns to the cell; the selected cell takes the theme's selection colour (`border-focus`).
- [x] **Indented markup** — what each tag wraps is written two spaces in; `unindentGrids` takes the indentation out before markdown reads the slide, so flush grids read as before and source ranges still point at the written text.
- [x] **Make even and size to fit** act on the tracks a cell is seen in: the nearest grid around it that the axis divides (`trackAt`).
- [x] **Aspect ratio** — `GridEditor.Content aspectRatio` draws the grid at a ratio (a slide's `16 / 9`) fitted inside its space; a cell's text starts at the cell's edge.
- [x] **Cell placement** — `<Cell align="start|center|end">` sets a cell's text (toolbar toggle; the default is not written) and `<Cell fit="cover|contain">` sizes its image to the cell (a button beside the image's address); the renderer reads both (`cellProperties`, theme `cellPlacement`), story `tags/Tags` `CellPlacement`.
- [x] **Boundaries are the lines seen** — a handle stands only where cells end (`trackBoundaries`), along those cells; a drag sizes every track of the cells either side in proportion, so a cell that spans tracks shrinks as one.
- [x] **Snap to the middle** — a dragged boundary within 8px of the middle of its two cells takes it; two tracks that are the whole axis are then written as even.
- [x] **Text sized to fit** — `GridEditor.Root autoSize` (on by default) makes a cell's text smaller, down to `minFontSize` (24 canvas px), while it would overflow the cell; `fittedText` in `cell-editors.tsx`. The editor only: a presented slide does not yet do the same.
- [x] **Cell roles** — `<Cell role="body|header|footer">` (toolbar menu; body is not written). The theme gives each role a text size in canvas pixels (`theme.cellText`: 100, 64, 36, Google Slides' 28/18/10pt at this canvas), which the editor draws at the scale of the grid (a size container) and the renderer applies to a cell that states its role.
- [x] **The theme at Google Slides' proportions** — `h1` 100, `p` and list items 64, the footer 36 (28/18/10pt), so a cell with no role renders at the body role's size and the editor and the slide agree; the other tags keep their proportion to the body (`h2` 80, `h3` 64, `h4`, tables and code 52, a quote 76). Cards are the exception, sized for a card three or four to a row: title 64, list 44, text 40, and 48 in a flow grid as before. The Figma title and brand slides are unchanged. `PLUGIN.mdl` D-152 corrects D-113's footer size.
- [ ] **Source highlighting of indented cells** — the markdown editor reads a cell's text indented four spaces as code, so a heading there is not styled as one; the slide itself renders it correctly.
- [ ] **Renderer reads track lists** — `remark-slidev` `gridProperties` and `MarkdownSlide` only understand counts, so a presented slide does not yet draw sized tracks. When it does, its `gap-8` has the same fault the editor had: a `2fr 1fr` grid over a `cols="3"` one would miss by a third of the gap (about 11 canvas px), so the gap wants to become the cells' margin there too; the flow variant draws its arrows in the gap and needs its own answer.

Next phase (user TODO, 2026-12-02):

- [x] **Editor toolbar above the cell** — while the caret is in a cell's editor the editor's toolbar (headings, formatting, lists, blocks) stands in a popup above the cell, or under it when that would cover the grid's own toolbar. It is `Editor.FloatingToolbar` in `react-ui-editor`, for any editor with no room for a toolbar of its own: shown while focus is in the editor, the toolbar or a menu it opened; a press on it leaves the caret in the editor, and the keyboard's focus stays in it until an action or a closing menu hands it back; no dismissable layer, so Escape still returns to the cell. `Editor.View` now feeds the toolbar's formatting state itself. Stories `react-ui-editor/EditorToolbar` `Floating`, `GridEditor` `FloatingToolbarTest`.
- [x] **Multi-select** — a click with Shift, Cmd or Ctrl held adds a cell to the selection or takes it out, and focus goes to the cell rather than into its text; in the cell being typed in the same click still extends the text selection. With focus on a cell, Cmd/Ctrl-A selects every cell and Escape leaves that one. Role, alignment, "Make even", "Size to fit", "Image" and "Remove cell" act on every selected cell as one step to undo, which also restores the selection; the toolbar shows a role or alignment only where the cells share it; a split stays one cell at a time. `removeCells` in `grid-edit.ts` follows a cell through the folding of a nested grid. Story `GridEditor` `MultiSelectTest`.
- [x] **Cell toolbar owns alignment** — the toolbar over a cell being edited offers no task list and no table (`showTaskList`, `showTable` on the editor toolbar in `react-ui-editor`) and ends with align left, center and right, which write the cell's `align`. The grid's own toolbar no longer has alignment or the role selector, so a cell's `role` is set in the markup, and alignment is one cell at a time.
- [x] **Bento grid** — cells stand edge to edge with no gap and no rounded corners, and no border of their own: the lines are a layer of frames over the cells (`grid-editor.frame`), placed on the same tracks but out of the grid's flow, so the cells are laid out the same with the lines as without. A frame starts a line's width before its tracks so two cells share one line; a selected cell's frame stands over its neighbours', which shows its orange line whole. With no gap, tracks divide a grid's whole size, so two thirds across `cols="2fr 1fr"` is where the last column of `cols="3"` starts (they were a third of the gap apart). A boundary's handle is centred on the shared line. The space outside the page is the darker `deck-surface`. Story `GridEditor` `TrackAlignTest`.
- [x] **Show as presented** — a toggle at the end of the grid's toolbar draws each cell as the slide presents it, in the editor's own grid (`preview`, `defaultPreview`, `onPreviewChange` on `GridEditor.Root`). The tracks are the editor's and each cell's editor stays laid out, unseen, under the slide's drawing of the cell (`MarkdownSlideFragment`, in canvas pixels at the grid's scale), so no cell moves or changes size, a track sized to its text included; the lines layer, the handles and the selection are off and the grid is inert. It is not what `MarkdownSlide` presents today, which still ignores sized tracks and keeps `gap-8` (see Renderer reads track lists). Story `GridEditor` `PreviewTest`.
- [x] **The slide's theme in the editor** — the grid is painted from the deck's theme in both modes (`slideThemeClasses`, `useSlideThemeStyle`), and a cell's editor sets the slide's own type (`slideTypography` in `cell-editors.tsx`): its fonts and colors, headings at the theme's sizes as a share of the body's, normal weight and tight, a list's text set in by the slide's indent in canvas pixels (`--cm-bullet-list-indent` / `--cm-ordered-list-indent`, which `@dxos/ui-editor` reads and defaults to its own 24/36px), and the blank line between two blocks as tall as the gap the presented cell leaves (`BLOCK_GAP`, the `gap-8` of `PRESENTED`, block margins off). Text then stands within a pixel of the same place edited and presented, at any size of the grid. Stories `GridEditor` `PreviewTest`, `PresentedTextTest`.
- [x] **Snap to other grids' lines** — a dragged boundary is taken to the middle or to a track line of any grid it is not inside (`snapLines`, within `SNAP_DISTANCE` screen pixels; the middle wins a tie). A snapped size is written exactly (`resizeTracks` `exact`: shares to `SHARE_PRECISION` places, in lowest whole terms when they stand in a whole ratio, so a third is `1fr 2fr`); a free drag still rounds to two places. Story `GridEditor` `SnapLinesTest`.

## Phase 8: Template editor

Design: [DESIGN.md §10](./DESIGN.md). Components: `@dxos/react-ui-grid-layout` `GridView`,
`GridEditor`; `@dxos/react-ui-slides` `TemplateEditor`; stories `ui/react-ui-grid-layout/GridEditor` and
`ui/react-ui-slides/TemplateEditor`. Branch
`claude/jovial-clarke-b15275`.

- [x] **Spike** — `Template` schema and pure edits, `TemplateEditor.Root` / `Toolbar` / `Content`, snapping to
  magnetic lines and a 1rem grid, tracks as whole shares or rem, draw / move / resize regions, undo.
- [x] **Region properties** — `name`, `align`, `justify`, `role` on a region, edited in the toolbar.
- [x] **Size setting** — `width` and `height` edited from the toolbar, with the slide's as defaults.
- [x] **A dragged guide rounds its track's far line to a whole unit** — no fractional rem (user, 2026-12-03).
- [x] **One write per drag** — a drag holds a draft and commits on pointer-up; `pointercancel` and Escape drop it.
- [x] **Keyboard** — a guide takes focus and the arrow keys (a unit a press, Shift for ten).
- [x] **Validated value** — `normalizeGrid` drops cells that overlap, leave the tracks or repeat an id of the tree.
- [x] **`gridToTailwind` / `gridToHtml`** — the hierarchy as nested elements with literal Tailwind classes.
- [x] **Tracks in the UI** — add and remove a header, a footer and gutters; name a region.
- [x] **Tests that drag like a user** — keyboard, drag, properties and page story tests.
- [x] **Templates nest inline** (user, 2026-12-03) — one recursive schema (`GridCell.grid`), no cast; pure edits
  take a scoped grid (`gridAt`, `setGridAt`); region names unique across the tree (`gridIssues`,
  `uniqueGridKeys`).
- [x] **One Grid and Cell drawing** (user, 2026-12-03) — `GridView` draws a page, a grid in a cell, the `<Grid>` a
  slide writes and the editors' frames; `<Grid>` tracks take `fr`, `rem`, `px`, `auto`.
- [x] **Generic grid layer** (user, 2026-12-03) — `src/grid`, `GridView`, `GridEditor` with stories and tests that
  use no slide; `TemplateEditor` composes `GridEditor` and adds page size, unit, edges and roles.
- [x] **Editing a grid in a cell** — divide a cell, enter (double click, Enter), leave (Escape, button), a path
  line; every edit applies to the grid you are in (`NestTest` in both editors' stories).
- [x] **Unit of the guides** (user, 2026-12-03) — `GridEditor` prop `unit` (rem, default 1); `Template.unit`,
  edited beside the page size; tests at 0.5, 2 and absent.
- [ ] **Property tests** of `moveLine` and `expressTracks`.
- [x] **Its own package** — `@dxos/react-ui-grid-layout` (user, 2026-12-03), private: the model (`/model`, no
  React), `GridView`, `GridEditor` and their translations moved out of `@dxos/react-ui-slides`, which depends on it
  and exports none of it.

## Phase 9: Slide editor on a template

- [x] **Regions in the markup** — slot markers for any region name, `::a+b::` for a merge; `splitRegions`,
  `layRegions`, `placeRegions` and the write-back, with unit tests. A slide names its page by `Slide.template`,
  not by frontmatter.
- [x] **`SlideEditor`** — a template and a slide's text in; select, type, join and take apart regions; no track
  editing. Undo, keyboard and multi-select.
- [x] **Regions across the tree** — a region is a cell with no grid, at any depth; a join is of neighbours in one
  grid (`mergedRegion`; `NestedTest`).
- [x] **Images in `SlideEditor`** — `SlideEditor.Image` sets the selected region's picture (address, fit, remove);
  a region of one image titled `cover` or `contain` gives the picture its box (`regionImage`, D-122).
- [x] **One renderer** — `MarkdownSlide` draws the edited and the presented slide; only the region with the caret
  is an editor.
- [x] **Half-pixel test** — `IdenticalTest`, and `NestedTest` for a page with a grid in a cell.
- [x] **Remove `GridEditor` for slide markup**, its cell editors, `grid-edit.ts` and the markup tree and writer
  only they used (user, 2026-12-03).
- [x] **ECHO `Presentation.Template`** (`org.dxos.type.slideTemplate@0.1.0`) with grids in cells and `unit`,
  `Slide.template`, `Presentation.templates`, `useSlideTemplate`, `Presentation.getPage` / `setPage`.
- [x] **`PLUGIN.mdl`** — `SlideTemplate`, F-15 and decisions D-116 to D-135.
- [x] **In the app** (user, 2026-12-03) — the region editor replaces the slide preview in `SlideEditorArticle`'s
  split and in the companion (`SlideRegions`); a read-only host keeps `SlidePreview`. A template opens as
  `TemplateArticle` and is listed in a `Templates` folder under its presentation.
- [ ] **Open a template from the navigation tree in the running app** — covered by a graph test and a story of
  the article; not yet tried in Composer itself.
- [x] **Make and remove a template in the app** — the `Templates` folder's `New template` action adds a page
  (`createTemplateActionsExtension` calls `Presentation.addTemplate`) and the space's Delete removes one; see
  "Templates are added and removed in the app" below.
- [ ] **Make and remove a template in the running app** — covered by `app-graph-builder.test.ts` and
  `delete-slide.test.ts`; not yet tried in Composer itself.

## Phase 10: Layouts as templates

- [x] **Built-in templates** — one per named layout, regions named as its slots, padding and gaps as gutter tracks,
  `bleed:` as a variant (`layoutTemplate`).
- [x] **`MarkdownSlide` draws through `GridView`** — `layouts.tsx` is gone.
- [x] **Layout stories and tests** hold (`Layouts.stories.tsx`, `MarkdownSlide.test.tsx`); two geometry changes are
  recorded as D-121, and the 8rem title row of `two-cols-header` stays (user, 2026-12-03).
- [x] **The DXOS deck** in plugin-debug (`samples/cloudflare`) on templates: its four grids of cards are pages from
  `gridTemplate`, owned by the presentation, and no slide writes `<Grid>`. `cards-3` is nested: one cell under
  the title holds the row of three cards as a grid of its own.
- [x] **`autosize: true`** — a slide's body shrinks until each region fits its cell (F-15.21, D-157); the deck's
  `thesis` slide uses it (`MarkdownSlide/autosize.ts`, stories `Autosize` and `AutosizeFits`). After review an
  embed keeps its size and the fit follows the theme and late fonts (D-159, story `AutosizeEmbed`).

## Phase 11: Later

- [ ] **Presenter view** — notes, next slide, timer.
- [x] **One article for every page** (user, 2026-12-04): `TemplateArticle` edits a kept page or a layout, which
  it copies on the first edit; `DefaultTemplateArticle` is gone (D-161). Story tests `StoredTest`,
  `LayoutCopyTest`, `LayoutSwitchTest`.
- [x] **A renamed page keeps its slides** (user, 2026-12-04): `Presentation.keepLayouts` rewrites the `layout:` of a
  slide whose page a rename moves; `useKeptLayouts` runs it from `PresentationArticle`, `SlideEditorArticle` and
  `TemplateArticle` on a rename only (D-165). Not covered: a rename while none of them is open. Story
  `TemplateRenameTest`.
- [x] **Slug layout names, region completion, real markdown editor in stories** (user, 2026-12-04): `layout:`
  names a kept page by `toSlug(name)` (`layoutName`, `findTemplate`); `::` completes to the slide page's regions
  (`regionCompletion`, `regionNames`, `slideCompletion` `template`); `slideMarkdown` is the one editor setup the slide
  editor, `SlideSourceEditor` and the presenter stories' `SourceEditor` share (D-164). Story `RegionCompletion`.
- [x] **A new row or column comes with a cell** (user, 2026-12-04): `GridEditor.Root` `fillTracks` (set by
  `TemplateEditor.Root`) runs `fillGridTrack` on each track the count menus or a ruler add, so the slide editor shows
  an empty box for it at once (D-163). Story `TemplateRowTest`.
- [x] **Edit the slide's template from the slide editor** (user, 2026-12-04): a third mode (markdown / slide /
  template) shows the slide's page in the page editor; a layout's first edit adds a copy and names it in the slide's
  `layout:` (D-162). The slide and the page stand in the same place (`GridEditor.PAGE_INSET`, `SlideEditor.Content`
  `rulers`), and an open box's formatting tools join the slide editor's toolbar row. Stories `Template`,
  `TemplateCopyTest`, `TemplateKeptTest`; react-ui-slides `FormatTest`.
- [ ] **Content of a deleted cell** — `::c1::` text whose cell was removed from the page is appended to the leading
  cell (`layRegions`), where it overflows a short title cell onto the cells below. Decide whether the editor should
  offer to move it into a cell.
- [ ] **Auto size font** — user todo, 2026-12-04: "Auto size font". A region's heading runs past its cell (a
  three-column slide titled `Collaboration`). `autosize: true` (F-15.21) fits a slide only when its frontmatter
  asks; decide whether fitting becomes the default, whether it fits each region on its own, and that the region
  editor shows the fitted size while typing.
- [x] **Markdown table editor on the grid editor** — user todo, 2026-12-03: "use the grid editor to create a
  react-ui-editor markdown table editor". Built 2026-12-03 as `TableEditor` and the `tableEditor()` extension in
  `@dxos/react-ui-editor`, over a table model in `@dxos/ui-editor` and two generic options of `GridEditor`
  (`omit`, `fitted`); wired into plugin-markdown. As built, and the default taken while the user was away (in
  place, limited to what GFM can store): DESIGN.md §10, "The markdown table editor".
  - [x] `@dxos/react-ui-editor` is published and depends on `@dxos/react-ui-grid-layout`, so the grid layout package
    is public (user, 2026-12-03): `0.0.0` holds its place on npm, with `publish-all.yml` as its trusted publisher.
  - [ ] Not tried in Composer itself: a table in a real document (story and story tests only).
  - [x] The rulers show only while the table has the pointer or the focus (the toolbar: the focus only, below),
    over what is around the table, with no space kept for either (user, 2026-12-03): `GridEditor.Root` `rulers='hover'`, and the
    toolbar floats in the widget's frame.
  - [x] The arrow keys carry the caret from the text into a table and out again (user, 2026-12-03):
    `tableEditorWidgets` `onEnter`, `leaveTable` with a crossing. Story tests `CrossTest`, `OverlayTest`.
  - [x] Five corrections (user, 2026-12-03): the table's left line is no longer cut off; a cell a key arrives at
    has the caret at the end of its text; each row has a handle at the table's right, and each column one over
    it, that selects it and opens its menu (`GridEditor.Content` `trackActions`); the header row has the drawn
    table's background; alignment is three toggle buttons. Story tests `ArrowTest`, `OverlayTest`,
    `StructureTest`.
  - [x] Seven more (user, 2026-12-03): one handle at the column and the row under the pointer in place of the
    whole rulers (`rulers='hover'`); the header row's menu only adds a row below or removes it; a block of cells
    shows no text selected in the cell it grew from; every menu item has an icon; fainter lines; a line before
    the alignment buttons; and a bug: the toolbar's padding took the press meant for a column's handle. Story
    tests `OverlayTest`, `SelectionTest`, `StructureTest`, `HoverRulersTest`.
  - [x] The handles are one round icon button, the same over a column and beside a row (user, 2026-12-03). The
    toolbar is shown only with the focus (agent call: under the pointer alone its buttons were switched off).
  - [x] The toolbar is shown with the pointer too (user, 2026-12-03); a bug: a handle went before the pointer
    reached it, and now takes the pointer over the whole of its track.
  - [x] The toolbar is shown only with the focus in the table or in a menu of it (user, 2026-12-03, taking back
    the line above; `usePointedCell` is gone). Story test `OverlayTest` steps 8 to 11.
  - [x] A new table is three by three and empty, with the caret in its first cell (user, 2026-12-03). Story test
    `Editor` `TableTest`.
  - [x] Backspace after a table and Delete before it go into the table and delete nothing (user, 2026-12-03).
    Story test `DeleteTest`.
  - [x] Review of the pull request: an edit is made of the table as the document holds it, found by a name the
    table keeps; typed text goes to the cell it was typed in, followed through a peer's rows, columns and edits
    of the same row; the header states the columns; a table that holds a
    suggested change is shown as its markdown. Tests `table-editor.test.ts`, story test `PeerTest`.
  - [x] The row under the header has no "Move row up" (user, 2026-12-03). The other row and column edits were
    checked (user): one that cannot be made is left out of the menu, a column's say left and right, and several
    rows or columns are named as several. Story test `StructureTest` steps 7 to 9.
  - [x] The header row's menu has no "Remove row" (user, 2026-12-03): it only adds a row below.
  - [x] Tab in the last cell adds a row and puts the focus in its first cell (user, 2026-12-03). Story test
    `CellTest` step 6.
- [x] **Grid lines for looking at a layout** (user, 2026-12-03): `GridView.Debug` draws the lines of every grid
  under it, gray and one pixel of the screen thick at any scale; the sample deck's stories take a `gridLines`
  arg and `GridLines` has it on. Stories `ui-react-ui-grid-layout-gridview--default`, `PlainTest`, `LinesTest`.
- [x] **Templates are added and removed in the app** (user, 2026-12-03): every presentation has the `Templates`
  folder, which lists its pages and then the layouts; `New template` adds a page and opens it; a page is deleted by
  the space's Delete, which undo takes back; the first edit of a layout adds a copy the plank then writes to
  (`TemplateArticle`). Tests: `app-graph-builder.test.ts`, `Presentation.test.ts` (`addTemplate`),
  `delete-slide.test.ts` (`deleting a page`), story test `LayoutCopyTest`. Not tried in Composer itself.
- [x] **Give a slide a page the presentation keeps** (agent, for the user's "add and remove", 2026-12-03; key
  decided by the user, 2026-12-04): the layout picker of the slide toolbar lists the presentation's pages ahead of
  the layouts, each drawn with its own regions. Picking a page writes its name as the slide's `layout:`, one step
  of the editor's undo; `Slide.template` is gone. Tests: `templatesAtom.test.ts`, `edit.test.ts`
  (`frontmatterLayout`), `Presentation.test.ts`, story test `TemplatePick`.
- [x] **Columns start at the top** (user, 2026-12-03): the columns of `two-cols`, with or without `bleed`, no
  longer centre what they hold; the text beside the picture of `image-left` and `image-right` still does. Test:
  `layout-templates.test.ts`.
- [x] **Type a track's size on the ruler** (user, 2026-12-03): double click a size, or Enter on a track; the
  ratio of two columns a gutter divides is typed (`2fr`). Tests: `layout.test.ts`, story test `TrackSizeTest`
  (`ui-react-ui-grid-layout-grideditor--gapped`).
- [x] **A guide sizes the track before it** (user, 2026-12-03): a column in `fr` that is dragged is written in
  `rem` on the unit, and in `fr` again near the line of a half share (`0.5fr`, `1fr`, `1.5fr`; never `1.566fr`);
  the tracks after it move along, and the other shares give way together; a gutter's right edge sizes the gutter and the columns
  keep their ratio. Tests: `layout.test.ts`, `template.test.ts`, story tests `GuideTest`
  (`ui-react-ui-grid-layout-grideditor--gapped`) and `GuideTest`, `SnapTest`, `DistributeTest`, `UnitTest` of the
  template editor. Tried by hand in `TemplateArticle`'s `Layout` story; not tried in Composer itself.
- [x] **A template clicked in the navtree opens** (user, 2026-12-04): each template has a URL of its own that
  resolves back to it (`represents` on app-graph's `UrlBinding`). Tests: `path-resolution.test.ts`,
  `app-graph-builder.test.ts`.
- [x] **Markdown or slide** (user, 2026-12-04): the slide editor shows the markdown or the slide's region editor,
  switched in the toolbar; the split is gone. Story tests of `SlideEditorArticle`.
- [x] **A track's context menu** (user, 2026-12-04): right-click, the context-menu key or Shift+F10 on a track's
  handle opens insert, move and remove, labelled as in the markdown table editor. Tests: `grid.test.ts`, story
  tests of `GridEditor`.
