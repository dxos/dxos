# Scene editor common core — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One data model (`@dxos/scene`) and one editor (`SceneEditor` in react-ui-canvas-editor) for 2D and 3D scenes, each
dimension supplying only a `DimensionConfig`; react-ui-canvas's own `View`/`Node`/`Link` model, `Intent` and
`ViewStore` are retired, and every consumer moves to the shared model.

**Architecture:** `@dxos/scene` owns data (`Model<O, S>`, `Layout<E, S>`, `Scene<C>`), edits (`LayoutIntent`,
`ModelIntent`), styles (`Style2D`/`Style3D`, `StyleCatalog`, `resolveStyle`). react-ui-canvas is the surface:
the 2D engine, the 3D renderer (`/3d`, `/io`), the read-only views, element kinds and headless rules.
react-ui-canvas-editor is the application: the editor core (store, command table, history, clipboard, panels,
timeline) and both dimension configs with their viewports (Task G.1; react-ui-scene is removed). A viewport renders,
picks and turns gestures into intents; it never writes ECHO and never owns a command.

**Tech Stack:** Effect Schema, ECHO (`@dxos/echo`), React, effect atoms (`@effect/atom-react`), Babylon.js (3D),
Manifold (solids), vitest, storybook (localhost:9009).

**Spec:** `packages/ui/react-ui-canvas/docs/COMMON-CORE.md` (decisions 1–20; step 0 = one DSL target; the element base is
react-ui-canvas's current schema, decision 12). Spec decisions are recorded in
`packages/common/scene/SPEC.mdl` (latest D-89+).

## Rulings during execution (pending user review)

- **R-1 (2026-10-30, coordinator): `Scene.Command` stays as the interchange protocol for external formats.** It is a
  protocol between the diagram engines and four backends (`ContentHandler`: SVG, tldraw, excalidraw, canvas), not
  just the canvas's input. The canvas backend and the SVG renderer move to `Layout2D` (the canvas handler emits
  `LayoutIntent`s); tldraw and excalidraw keep consuming commands. Task 0.5 retires the commands as a _data model_
  only. Rejected: three new `Layout2D` → tldraw/excalidraw/SVG converters with read-back (not in scope). Cost if
  wrong: those converters later.
- **R-2: phase A's data re-base (A.1, A.4) runs before tasks 0.2–0.4,** so phase 0 emits the final element shape
  instead of stage 2's (`kind`/`order`/`from`/`to`) and nothing is redone. Order: 0.1 (done) → A → 0.2–0.5 → B → C.
- **R-3: diagram objects become relative composites (decision 18) once the canvas renders instance `scale` (C.1).**
  Until then canvas output stays flattened, so diagrams don't change appearance. The composite switch is a task at the
  end of C.
- **R-4 (2026-10-30, user): a diagram drawn onto the 2D canvas keeps the canvas's own link routing.** Link elements
  store only their endpoints, so the diagram engine's routed bends are dropped (app-framework: 19 → 0), as the legacy
  canvas did; SVG, tldraw and excalidraw output keep them. Rejected: an optional `route` on link elements drawn while
  both ends stay put, as `DiagramConnector` does. Cost if wrong: that field and its invalidation rule later.
- **R-5 (2026-10-30, user): diagram objects become relative composites in E.2, not C.4.** A link end can name an
  element inside a composite, so a cross-object arrow keeps attaching to the shape, not the composite's frame. C.4
  delivered the instance scale only (9e5c3e81f44); the composite switch moves to E.2's diagram handler rewrite.
- **R-6 (2026-10-30, user): the engine's `class`/`style` rename (C.5) folds into E.1.** The names are retired with
  the View model that stores them; no ECHO migration.
- **R-7 (2026-10-30, user): decision 20's `black`/`white` hues are approved.**
- **R-8 (2026-10-30, agent, D.1): a mode is a rule between an edit and its write, over the document's
  `Scene.LayoutRecord2D`.** `latticeConstrain(layout: Scene.LayoutRecord2D, intent: LayoutIntent)` lives in
  react-ui-canvas `src/modes/` (the editor holds records, not the ECHO `Layout2D` class). `DimensionConfig.constrain(layout,
intent, { snap })` is applied by `SceneEditor` to every write (gestures, commands, paste, the Properties form);
  config2d selects the lattice when `layout.lattice` is set and snapping is on. The 2D viewport still wraps the canvas
  engine (C.1's `RenderList2D` was not built), so it also drives the engine with a lattice projection from
  `layout.lattice` for the drag preview and guides, and redraws a drag the mode refuses or rewrites as stored. The
  engine projections stay until E.6. Cost if wrong: the rule runs twice per drag (engine and editor), which is
  idempotent but redundant until E.6 removes the engine's.
- **R-9 (2026-10-30, agent, D.1): plugin-canvas keeps the Canvas settings (`lattice`, `projection`) as its mode
  switch until E.2.** The scene/2 migration does not write `Layout2D.lattice`, and config2d leaves the layout's mode
  off when a host passes its own projection. Cost if wrong: in plugin-canvas a lattice canvas is held to its cells by
  the engine only (a paste or a Properties edit is not snapped) until E.2 moves the switch onto the layout.
- **R-10 (2026-10-30, agent, D.1, parity): 3D gets no lattice.** `lattice` is a 2D-only layout field (A.1); the
  `constrain` hook is shared, so a 3D mode would plug in the same way.
- **R-11 (2026-10-30, agent, D.2): a layout is dynamic when its `arrange` is `{ kind: 'dynamic' }`.** The plan names a
  `graph` field A.1 never added; `arrange` is the existing typed field for "how the layout places elements with no
  position", and `applyIntent` already pins an element a person moves in an arranged layout, which is exactly the
  overlay. The graph is the layout's shapes (nodes) and links (edges); the overlay is the pinned shapes' centres;
  `arrange.params.arrange` picks the engine's arrangement. `dynamicConstrain` pins a shape whose centre an edit
  changes (the engine writes a drag as the whole element, not a `move`) and, when the graph changes, re-places every
  unpinned shape. Cost if wrong: a dedicated field later and a rewrite of `arrange.kind` in stored layouts.
- **R-12 (2026-10-30, agent, D.2): constrained mode is ported but not wired — blocked on a write path.**
  `constrainedConstrain(layout, intent)` returns the rewritten intent and the layout's new `constraints`, but the
  shared write path (`LayoutIntent`, plugin-canvas `applyLayoutIntent`, the `layoutSource` history) reaches only
  elements, so nothing can write `Layout2D.constraints` as one undoable step with the positions. Needs a user ruling:
  (1) a `LayoutIntent` kind for layout fields, written and undone with the elements; (2) constraints stored on their
  subject element; (3) a host callback like `onLayersChange` (not undoable). Until then plugin-canvas's constrained
  canvases keep the engine projection over `layout.props.constrained`. Cost if wrong: none yet; the rule is pure.
- **R-13 (2026-10-30, agent, D.2, parity): 3D gets neither dynamic nor constrained mode in this phase.** Both are
  2D-only today (the engine's projections); the shared `constrain` hook is where a 3D arrangement would plug in.
- **R-14 (2026-10-30, agent, D.3): scoring reads a `Layout2D` through the 2D viewport's read model, not a
  `RenderList2D`.** C.1's `RenderList2D` was not built (the viewport reads layouts through react-ui-scene's
  `toCanvasView`), so `scoreLayout2D(document, layout, registry, objective?)` and `layoutDiagramObjects` live beside
  that adapter in react-ui-scene `src/canvas/score.ts` and grade the layout exactly as the canvas draws it. Cost if
  wrong: a move next to `toRenderList2D` once it exists; the scorers do not change. Parity: scoring is 2D-only, as the
  diagram `Objective` grades 2D diagram objects.
- **R-15 (2026-10-30, user, D.2): R-12 option 1 — constraints are written through a layout-field intent, undone
  together with the elements.** The agent's shape (2026-10-30, agent): `LayoutIntent` gains
  `{ kind: 'layout'; patch: LayoutPatch }`, where `LayoutPatch` is the 2D layout fields a mode owns (`lattice`,
  `constraints`; `layers` can join later): a key with a value sets the field, a key set to `undefined` unsets it, an
  absent key leaves it; a batch's patches merge in order. `applyIntent` applies it with the element intents (3D ignores
  it; `isLayoutIntent(…, '3d')` refuses it), plugin-canvas `applyLayoutIntent` writes the changed fields in the same
  `Obj.update`, and `layoutSource` versions `['lattice', …]` and `['constraints']` so undo/redo restores both.
  `constrain2D` selects constrained mode when the layout's `constraints` is set (even empty), ahead of lattice and
  dynamic and regardless of snapping (the solver owns placement), and emits `batch[rewritten intent, layout patch]`
  only when the edit moved, created or deleted a shape. plugin-canvas still keeps its engine projection as the mode
  switch (R-9). Cost if wrong: the patch shape is in the intent schema, so a rename touches stored-intent consumers
  (none persist intents today).
- **R-16 (2026-10-30, agent, E.1, parity): `SceneView2D` and `SceneView3D` become one host.** plugin-canvas
  `SceneArticle` renders the shared editor over `useSceneEditor(canvas, dim)` (layouts, history, intent and model
  writes, layers, lock, dock, shots, made-on-demand layouts: the same code in both dimensions) and a per-dimension
  `SceneDimension` (config, display, camera, Styles catalogs: `useDimension2D`, `useDimension3D`). The legacy engine
  view (`CanvasEngineView`, a pre-scene canvas before it migrates, or in a section or slide) moves to `CanvasArticle/`
  and keeps its View store until E.6. Cost if wrong: none; the host is a refactor of what both views did.
- **R-17 (2026-10-30, agent, E.1): `canvas-content.ts` and `layout-writer.ts` stay, as the illustrator's command
  bridge only.** `SceneHandler` applies `Scene.Command`s (kept by R-1) to content records, which are Views; the content
  facade reads them from and writes them to `Layout2D` through `layout-writer`. A handler that writes `Layout2D`
  directly is R-5's composite switch, which is its own task, not E.1/E.2's. Every other consumer moved off: the
  Properties companion's named styles (`model/named-styles.ts`, over `Layout2D` with update intents), the card, the
  `Apply`/`Patch`/`AddGenerator` operations and the tldraw import (E.2). The shared helpers (`plain`, `same`,
  `canvasModel2D`, …) moved to `model/records.ts`. Cost if wrong: the handler rewrite, which R-5 already owes.
- **R-18 (2026-10-30, agent, E.1): react-ui-scene `canvas/adapter.ts` stays until E.6.** The 2D viewport still wraps
  react-ui-canvas's engine, which renders Views (R-8), and `Scene2DView`, the scene/2 migration and the clipboard read
  through the same mapping. Cost if wrong: none; E.6 deletes it with the View model.
- **R-19 (2026-10-30, agent, E.1): `layout-store.ts` goes with E.2,** when `Apply`/`Patch`, its last users, write
  layouts through intents; until then it binds through `layout-writer` as before.
- **R-20 (2026-10-30, agent, E.1, parity): the 2D card draws through react-ui-scene `Scene2DView`, as the 3D card
  draws through `Scene3DView`.** `Scene2DView` gained the host's node types, a fit margin, a `grid` switch and the
  per-layout lattice projection the 2D viewport uses (`layoutProjection`, shared). Rejected: `SceneArticle` in the
  card role, which makes an editor store and history per card in a grid of cards. Cost if wrong: the card renders
  `<SceneArticle role='card'>` instead.
- **R-21 (2026-10-30, agent, E.3): a `CanvasBoard` keeps its stored graph (`layout: { nodes, edges }`), read and
  written as a `Scene.LayoutRecord2D`.** react-ui-canvas-compute `createBoardStore` reads the board as one layout
  (shapes, then links, on one z sequence) and writes every edit as a `LayoutIntent` reconciled back in place, so
  persisted boards and the compute graph's node ids stay valid with no migration (`canvas-board.test.ts` pins a
  persisted board). Rejected: a `Layout2D` Ref on the board with an ECHO migration. Cost if wrong: that migration later.
- **R-22 (2026-10-30, agent, E.3): no `ElementKindRegistry` exists yet, so compute kinds are its NodeDefs registered by
  schema in @dxos/scene `KindRegistry` (`computeKinds`).** The NodeRegistry rename is E.4's (`ElementKindSpec`). Cost
  if wrong: a rename of `computeKinds`' source when E.4 lands.
- **R-23 (2026-10-30, agent, E.3): compute's viewport lowers kind fields into `props.canvas` and lifts its writes
  back.** Kind fields sit on the element (decision 13), but the 2D viewport's adapter carries a node's own fields only
  in `props.canvas` (R-18), and E.1/E.2 own that adapter. `createComputeViewport` (`scene/config.tsx`, over
  `scene/viewport-form.ts`) wraps config2d's viewport: draws the lowered form, lifts create/update/batch intents, and
  keeps a stored value (a Ref) its write left equal. Link canvas fields (`type`, `ends`) stay in `props.canvas`, as
  every 2D link does. Cost if wrong: none beyond the pass per render; delete it when the viewport draws kind fields (E.6).
- **R-24 (2026-10-30, agent, E.3): the compute graph mirrors the board by diffing the layout before and after each
  write.** `createComputeProjection` removes and adds compute nodes and edges for changed shapes and links; it refuses
  self-links (`applyIntent` accepts them), gives a created compute shape a new node id when its own is missing or
  claimed (a paste), and deletes trigger objects only on a direct delete, never on undo/redo (`restored`, called by the
  board's `VersionedSource`). Cost if wrong: one diff per write, linear in the board.
- **R-25 (2026-10-30, agent, E.3): runtime ports (a function's schema) are drawn, never stored.** Cost if wrong: none.
- **R-26 (2026-10-30, agent, E.3): output bullets are drawn beside each link's path, not in a viewport layer,**
  because the 2D viewport has no overlay slot and E.1/E.2 are editing it. Cost if wrong: a move into an overlay slot.
- **R-27 (2026-10-30, agent, E.3): plugin-conductor's board edits only in its article role,** by the shared editor's
  role rule (`editsInRole`); a section draws it as a picture. Before, the section edited too. Cost if wrong: pass
  `role` as `undefined` from the section surface. Approved by user:richburdon, 2026-10-30.
- **R-28 (2026-10-30, agent, E.3): the compute stories' debug sidebar became the `Compute` inspector section**
  (the selected node's type, id and ports, else the graph's diagnostics). Cost if wrong: a story-only panel again.
- **R-29 (2026-10-30, agent, E.3, parity): no change to the shared editor contract; compute boards are 2D-only.**
  The compute config is config2d plus its own section and viewport wrapper; react-ui-canvas-compute gains a workspace
  dependency on react-ui-scene for `createConfig2D`. 3D: nothing to do. Cost if wrong: none.
- **R-30 (2026-10-30, agent, E.2): `CanvasOperation.Apply` on a `Canvas` takes `LayoutIntent`s for one layout (`view`,
  the open scene's by default), checked in that layout's dimension, and records over `canvasSource` (every layout the
  canvas lists, keyed by layout key); `Patch` patches the same source.** A legacy `Drawing.Canvas` keeps the engine
  path. The operation is freehand: the layout's mode (`constrain2D`) is the editor's, in react-ui-scene. Cost if
  wrong: an agent's move on a lattice layout lands off its cells (apply `constrain2D` in the handler), and a patch
  recorded before E.2 (heads `layout:<key>`) no longer applies (the tracker's log is per session). The user chose
  (2026-10-30) to snap in the handler and to drop pre-E.2 patches rather than migrate them: `Apply` now runs
  `constrain2D` with `snap: true` over the layout's record and refuses an edit the mode refuses with
  `InvalidIntentError`. `constrain2D` moved to `@dxos/react-ui-scene/canvas`, the subpath operations already load, so
  the handler does not pull in the editor or the 3D renderer.
- **R-31 (2026-10-30, agent, E.2): `layout-store.ts` is deleted.** Its tests of the kept writer moved to
  `layout-writer.test.ts`; store-only tests (View atom, camera, shared scenes, `layout:`/`model:` heads, lattice and
  scored modes over the store) went with it, as `config2d.test.ts` covers the layout's modes. `migrate-scenes.test`
  reads Views with `fromEcho` + `toCanvasView` and writes with `makeLayoutWriter`. Cost if wrong: none beyond those tests.
- **R-32 (2026-10-30, agent, E.2): the tldraw importer still maps to Views, and `tldrawToLayout` reads each as the
  layout the engine writes (`fromCanvasView`, R-18).** `importTldraw` writes the group layouts and model objects with
  `writeDocument`, the page's layers, then its elements as create intents. A legacy canvas still takes the Views.
  Rejected: a second 742-line mapper while legacy needs the first. Cost if wrong: map to `Element2D` directly in E.6.
- **R-33 (2026-10-30, agent, E.2): `AddGenerator` on a `Canvas` is one create intent, its element the adapter's form of
  the generator node; `InspectGenerator` reads Views with `canvasDocument` + `toCanvasView`; `loadScene` is
  legacy-only.** Cost if wrong: none.
- **R-34 (2026-10-30, agent, E.2): the mode is the layout's.** `Canvas.settings.lattice`/`projection` stay in the
  schema, as stored canvases have them, and are read only to move the mode onto every 2D layout: the migration
  (`withSettingsMode`) and the writable article on open (`adoptLayoutMode`) set `lattice` (`DEFAULT_LATTICE`),
  `constraints` (from `props.constrained`) or `arrange: dynamic`, then drop the setting. The Properties Lattice toggle
  writes every 2D layout. `projection-model.ts` is deleted; `useDimension2D` passes no projection, so `constrain2D`
  applies. Cost if wrong: a canvas not opened since draws freehand in its card, and an older peer still reading the
  setting sees it freehand after adoption.
- **R-35 (2026-10-30, agent, E.2): the architecture samples are still built as legacy canvases through the illustrator
  builder, and migrating one carries its lattice onto its layouts.** Rejected: porting the tone and drill passes to
  `Canvas` now. Cost if wrong: the port, when legacy goes.
- **R-36 (2026-10-30, agent, E.2, parity): `Apply` and `Patch` edit a 3D layout as they edit a 2D one (tested); 3D has
  no mode to move.** `Scene2DView` lost its `createProjection` prop, which only the card passed. Cost if wrong: none.
- **R-40 (2026-10-30, agent, E.4): a UML class is an element kind stored in its final form.** `ClassNode` is
  `Schema.Struct({ ...Scene.Element2D.fields, type: 'class', label, attributes, methods })`, its own fields at the
  element's top (decision 13), checked by `ClassNode.kinds` (a `KindRegistry`). A class stored before E.4 (members under
  `props.canvas`, as the adapter wrote every node's own fields) draws as before and moves up on its next write; no ECHO
  migration. Cost if wrong: a migration of the classes written since, if kinds were to stay under `props.canvas`.
- **R-41 (2026-10-30, agent, E.4): `ElementKindSpec` lives in react-ui-scene `canvas/kinds.ts`, beside the View
  adapter, and replaces `NodeDefSpec` for plugin kinds only.** It is `NodeDefSpec` with the kind's element schema and an
  element-making `create`; `kindNodeDef(type, spec)` derives the canvas engine's node type (node base + the kind's own
  fields + `label`), and `kindRegistry(specs)` the `KindRegistry`. `CanvasCapabilities.NodeTypeContribution.spec` is an
  `ElementKindSpec` (plugin-uml, the plugin-canvas NodeTypePlugin story); react-ui-canvas's built-in types keep
  `NodeDefSpec` until E.6, which removes the engine form. Rejected: renaming `NodeDefSpec` across react-ui-canvas now
  (its built-ins are View nodes until E.6). Cost if wrong: a move of `ElementKindSpec` into react-ui-canvas when the
  engine reads elements.
- **R-42 (2026-10-30, agent, E.4): the 2D viewport takes `kinds` and moves kind fields itself.** R-23's
  `toViewportLayout`/`fromViewportIntent` moved from react-ui-canvas-compute into react-ui-scene `canvas/kinds.ts`
  (shared; `derived` names fields drawn but never stored, compute's runtime `ports`); `createConfig2D({ kinds })` wraps
  the viewport to lower each kind's fields into `props.canvas` and lift every intent back. plugin-canvas passes its
  contributed kinds (`useCanvasKinds`) to the article and lowers the card's document (`toViewportDocument`). A created
  kind element now drops the drawn `props.canvas` (compute's copy kept it). Compute keeps its own wrapper, as its ports
  come from the controller. Cost if wrong: none beyond a pass per render; E.6 deletes it with the adapter.
- **R-43 (2026-10-30, agent, E.4): the plugin-uml story renders `SceneEditor` with `createConfig2D({ nodes, kinds })`
  over an in-memory `SceneDocument`** (applyIntent on each write, no history), as E.3's stories host the shared editor.
  Cost if wrong: none.
- **R-44 (2026-10-30, agent, E.4, parity): UML is 2D-only; element kinds are shared, their drawing is not.** The
  `KindRegistry` and an `Element3D`-based kind schema work the same way in 3D; only `kindNodeDef` and the viewport
  lowering are 2D, because the 2D viewport draws through the canvas engine. 3D has no plugin kinds today. Cost if wrong:
  none.
- **R-50 (2026-10-30, agent, E.5): a generated graph is a dynamic `Layout2D` drawn by react-ui-scene `Graph2DView`.**
  `graphLayout(graph, options, positions)` (react-ui-scene `canvas/graph.ts`) builds the record: one shape per graph node
  at its `graphCenters` slot, a smart link per edge (D-31; `link.type` overrides), `lattice`, `arrange: { kind:
'dynamic', params: { arrange } }`, and each placed position as a pinned shape. `Graph2DView` renders it in
  `SceneEditor` with `createConfig2D({ nodes, capabilities })`, so `constrain2D` snaps a drag to the lattice and pins it
  (D.1, D.2); the placed positions reported back are the pinned shapes' centres. The graph is the host's model:
  `splitGraphEdit` hands deletes and drawn links to the host, and the view redraws as stored until the graph comes back
  with them. The layout is in memory only and never stored. Users: plugin-code `LatticeGraph` (so `DefinitionGraph`
  and `DataModelGraph`, built from `SpecModel`) and `ChangelogGraph`, plugin-code-graph `CodeGraphCanvas`,
  plugin-projects `FeatureCanvas`. Rejected: `Scene2DView` (a read-only picture: no drag, open, link or delete); a
  `SceneEditor` host per plugin (four copies of the same edit routing). Cost if wrong: the hosts set up their own
  `SceneEditor`s.
- **R-51 (2026-10-30, agent, E.5): a host type's own fields (a diagram frame's `element`, `heading`) go under
  `props.canvas`,** where the 2D viewport reads a node's fields (R-18). The card types have no fields of their own, and
  `diagram` is an engine type, not a kind, so R-42's lowering does not apply; the layout is never stored. Cost if wrong:
  top-level fields and a `kinds` pass when E.6 drops the adapter.
- **R-52 (2026-10-30, agent, E.5, parity): `Viewport2DOptions.capabilities` limits what a person may do, within what the
  layout's mode allows** (each AND-ed over the projection's): a graph view moves shapes, and links or deletes only when
  its host takes them. 3D has no gate but `readonly`, and graph views are 2D-only; a 3D graph would add the same option
  to `Viewport3D`. Cost if wrong: that option in 3D.
- **R-53 (2026-10-30, agent, E.5): plugin-projects `FeatureCanvas` moved too,** as `LatticeGraph` copies its pattern.
  Deleting a feature now reports the feature alone, never the arrows that go with it (`splitGraphEdit`); an arrow
  deleted on its own is still an unlink. Cost if wrong: none.
- **R-54 (2026-10-30, agent, E.5): graph views keep no undo history.** The legacy canvas kept a local one; the hosts
  store positions themselves, and the graph's edits are the host's. Cost if wrong: a `createHistory` over the view's
  record.
- **R-55 (2026-10-30, agent, E.5): plugin-debug, `Scene2DView` and tools/autocue are unchanged.** plugin-debug's compute
  presets write a `CanvasBoard`'s stored graph (R-21) and its fieldstone drawings are legacy canvases (R-35); nothing in
  it reads a View. `Scene2DView` reads through the adapter (R-18). autocue imports camera utilities only (`fitBounds`,
  `interpolateCamera`, `useViewport`). Cost if wrong: none.
- **R-56 (2026-10-30, agent, E.5): what E.6's gate still finds outside react-ui-canvas, and why.** react-ui-scene
  `canvas/adapter.ts`(+test) and `editor/Viewport2D.tsx`: the 2D viewport wraps the engine, which renders Views from a
  memory store (R-18). plugin-canvas `model/store.ts`, `CanvasArticle/CanvasEngineView.tsx`, `operations/patch-store.ts`,
  `model/layout-writer.test.ts`, `import/tldraw.ts`: the legacy canvas and command bridge (R-16, R-17, R-31, R-32);
  `samples/molecules/DataFlowView.tsx`: a sample drawing the engine over its own memory store. react-ui-canvas-compute
  `shapes/common/node-def.test.tsx`: the engine's `NodeViewProps.store` is a `ViewStore`. plugin-lighthouse
  `client/types.ts`: an unrelated `type Intent`. Cost if wrong: none.
- **R-60 (2026-10-30, agent, E.6): the tldraw importer writes `Element2D`s directly.** It no longer maps to Views and
  reads them back through the adapter (R-32); golden outputs pin the mapping. A link wholly inside a group no longer
  stays on the page with dangling ends, and the converter's legacy-target branch creates a scene `Canvas` too. Cost if
  wrong: none.
- **R-61 (2026-10-30, agent, E.6): a legacy `Drawing.Canvas` is read only through the scene migration.** Its article
  migrates it on open (`migrateSceneDrawing`, `useMigratedCanvas`); its section, slide and card draw `legacyDocument`
  read-only through `Scene2DView` (`LegacyCanvasView`), and a canvas a newer plugin saved stays read-only under its
  banner. The bound legacy store (`model/store.ts`), `CanvasEngineView`, its edit commands, clipboard text, tracker
  history and `patch-store.ts` are deleted (plugin-canvas D-14). Rejected: a writable legacy engine view, which keeps the
  View store alive for one dialect; migrating on every surface, which writes a document a slide only looks at. Cost if
  wrong: a linked drawing's frame in a legacy section, slide or card draws without its live contents until the article
  migrates it.
- **R-62 (2026-10-30, agent, E.6): agent operations that write migrate a legacy drawing first.** `Apply` and
  `AddGenerator` go through `sceneCanvasFor`/`sceneCanvasOf` (Apply provides `Database.layer` itself, as it declares no
  `Database.Service`), so they edit the migrated `Canvas`; `InspectGenerator` reads `legacyDocument` without writing;
  `Patch` refuses a legacy canvas with
  `LegacyCanvasError`. Cost if wrong: a patch recorded on legacy records before E.6 no longer applies (as R-30 dropped
  pre-E.2 patches).
- **R-63 (2026-10-30, agent, E.6, parity): the legacy animator stage is read-only, as `SceneStage` 2D is.**
  `CanvasStage` applies the sample to `legacyDocument` (`applySample`, `camera2DOf`) with shot node paths mapped to
  element paths (`legacyStageSample`, `legacyElementPath`), so the stage no longer needs `sampleView`. 3D: no legacy
  stage exists. Cost if wrong: an edit on a legacy stage, which the migrated stage does not offer either.
- **R-64 (2026-10-30, agent, E.6): `Scene2DView` takes `transparent`,** which a legacy slide passes so the slide shows
  through, as the scene article's picture viewport already does. 2D-only: no 3D picture view has a slide surface yet.
  Cost if wrong: none.
- **R-65 (2026-10-30, agent, E.6; superseded by R-67..R-70 once C.1/C.2 landed): the engine's View model, `Intent`,
  `ViewStore` and per-View timeline are NOT deleted; E.6's gate is not met (open question).** Deleting them means the 2D engine drawing elements and emitting
  `LayoutIntent`s itself, which is C.1/C.2 (both unchecked, size L): `SceneLayer`, the controller, projections, gesture
  hooks, inspectors, the generator host and the animated projection all read `View`s from a `ViewStore`. Renaming the
  store to pass the grep was rejected as hiding the model rather than retiring it. What the gate still finds outside
  react-ui-canvas: react-ui-scene `canvas/adapter.ts`(+test) and `editor/Viewport2D.tsx` (the engine's draw form,
  R-18); plugin-canvas `samples/molecules/DataFlowView.tsx` and `samples/endcard/EndCard.stories.tsx` (samples
  driving the engine directly, the second on its timeline); react-ui-canvas-compute `node-def.test.tsx`
  (`NodeViewProps.store`); plugin-lighthouse's unrelated `type Intent`. `layout-writer.test.ts` no longer uses
  `reduceIntent`. Cost if wrong: none; the decision is the user's.
- **R-66 (2026-10-30, agent, C.1): the render list is the View adapter moved into react-ui-canvas.** `RenderList2D` (in
  `viewport2d/render-list.ts`) is a layout's elements resolved against the document's objects and named styles into the
  engine's node and link shapes (the `@dxos/scene` shape catalog), with the layout's layers; `toRenderList2D(doc,
layout)` takes the layout record and `toRenderLists2D(doc, scene)` every 2D layout, the scene's first;
  `fromRenderList2D` is the write side, `styleClasses`/`namedStyles` the style mapping. `SceneLayer` draws a
  `RenderList2D`. Kind fields stay lowered by react-ui-scene's viewport (R-42), so no registry parameter. Rejected: a
  `RenderItem2D` of `Element2D` plus resolved `Style2D`, which would retype every node view (react-ui-canvas, compute,
  UML, plugin-canvas) for no change in what is drawn. Cost if wrong: node views retyped to elements later.
- **R-67 (2026-10-30, agent, C.2): `Canvas.Root` takes a document, and its draw state is a private cache of it.**
  `Canvas.Root` takes `document`, `scene`, `onIntent`/`onModelIntent`/`onTransaction` and `constrain` in place of
  `store`/`root`/`projection`/`history`. `useDocumentStore` (react-ui-canvas `hooks/canvas`) reads the scene's layouts
  into the engine's draw state before paint and never writes the document: a gesture previews in memory and its release
  leaves as one intent per changed layout (`layoutWrites`/`applyLayoutWrites`, moved from react-ui-scene to
  `viewport2d/writes.ts`); a write the mode refuses or moves, or one with no host, is drawn as stored. `Viewport2D`,
  `Scene2DView`, `DataFlowView` and the end card pass documents; `fromRenderLists2D` (the inverse of
  `toRenderLists2D`) builds one from render lists for stories and samples, and `useDocumentHost` (testing) applies the
  intents. `Viewport2D` and `config2d` stay in react-ui-scene, where R-42 put the kind lowering. The `Constrained`,
  `Dynamic` and `Animation` canvas stories are deleted: SceneEditor's `Constrained2D`/`Dynamic2D`/`Lattice2D` and the
  SceneAnimation stories cover them. A resize writes a `size` update (a whole-element `update`, as `layoutChanges`
  emits), not the plan's `scale` intent, which scales uniformly. **Parity:** 3D's `Viewport3D` already takes the
  document and emits on release. Cost if wrong: a host that wanted the store back wraps the document in its own.
- **R-68 (2026-10-30, agent, E.6): the engine plays no timeline; a host draws the document as its shot samples it.**
  `Canvas.Root` drops `timeline`/`onTimelineChange` for `playback` (duration, fps, loop), which bounds its clock and what
  `useExposedClock` publishes (it now takes that span, not a `Timeline`). Deleted: `model/timeline.ts` (`sampleView`,
  `sampleCamera`, camera keys), `engine/animate.ts`, the controller's time commands, `Canvas.Timeline`, the timeline
  keys (space, `,` `.`, `[` `]`, `K`), the Objects panel's Animate action, the `autoKey` atom and the camera track.
  `BASE_ANIMATABLE`/`OPACITY_PATH` move to `model/node-def.ts` for the legacy canvas stage, and `sampleDocument` is in
  the headless entry. The end card's keys are element paths (`overrides.opacity`; the logo's `center` and `scale` about
  its scale origin, its instance now carrying its parts' `frame` so it places as an origin and a scale); its film draws
  `sampleDocument` at the view's clock, and its Editor story is `SceneEditor` with the shot on the Timeline panel.
  Generators bind to the scene as drawn: per-step replay of bound motion goes, and a scene sampled anew each frame
  restarts their runs (a cost only for long generator films, of which there are none). **Parity:** 3D had no engine
  timeline; both dimensions key and play shots through `SceneEditor.Timeline` (decision 16). Cost if wrong: a host that
  keys in a bare `Canvas.Root` moves to `SceneEditor`.
- **R-69 (2026-10-30, agent, C.2/E.6): the engine edits its draw state with scene edits; `Intent` and the projections
  retire.** Deleted: `Intent`, `reduceIntent`, `isIntent`, `engine/projection.ts` and the freehand, lattice,
  constrained and dynamic projections. An edit is a `SceneEdit`, `(scene) => scene` (`utils/edits.ts`: `moveNodes`,
  `resizeTo`, `insertNode`, `insertLink`, `deleteElements`, `reorderElement`, `updateElement`, `arrangeScene`,
  `chainEdits`; `putLayer`/`removeLayer`/`mergeLayers` in `utils/layers.ts`). `engine/draw.ts`'s `DrawScene` (`scene`,
  `apply`, `capabilities`, `constrain`, `lattice`) replaces `Projection`, and `useDrawScene` replaces
  `useViewProjection`. `Canvas.Root` drops `createProjection` for `capabilities`, intersected with what the layout
  allows (a lattice layout allows no arrangement), and reads each layout's lattice from the document. A preview goes
  through the host's mode: `constrainEdit` (`viewport2d/writes.ts`) turns the edit into the layout intent the release
  would write, constrains it and draws the result, so a drag shows its landing, or its refusal, as the editor will store
  it. The release writes freehand, and the mode decides what is stored (R-67). The history keeps only the store; a
  projection's own model is gone. The graph and rank placements move to `modes/graph.ts` and `modes/ranks.ts`.
  `useDocumentHost` takes a `constrain`, so the Canvas `Lattice` story keeps its mode. A drag-created spline still has
  no control points (`createLink`, unchanged). This supersedes R-8's engine lattice projection. **Parity:** 3D has no
  engine projection; its edits pass the same editor `constrain`, and 3D has no splines. Cost if wrong: a preview runs
  the mode once per pointer move (a diff and a render-list read of the open layout).
- **R-70 (2026-10-30, agent, E.6): the View model retires; the engine draws `RenderList2D`s from a draw state of its
  own.** `model/store.ts` (`ViewStore`, `createMemoryStore`, `MemoryViewStore`, `putView`, `isRoot`, `versions`) moves to
  `engine/draw-state.ts` as `DrawState` (`createDrawState`, `updateView`, `drawStateVersions`), which only the engine
  writes: hosts supply documents (R-67), so nothing outside the engine builds one. Node views and `SceneLayer` read
  `DrawnLists` (`model/lists.ts`: `view(id)` and `styles`; `staticLists` for a test or a still) in place of
  `NodeViewProps.store`. The `View` type and `ViewMap` are renamed `RenderList2D` and `RenderLists2D`, defined once in
  `model/types.ts` (the engine's own type, so `viewport2d` imports it, not the other way), and `kind` is
  `Scene.LayoutKind`; `ViewKind`, `createViewSchema`, the `View` schema, `OpenView` and `withLegacyView` are deleted.
  A legacy `frame` node is read by plugin-canvas's `upgradeNode`, where stored canvas records are upgraded, and tested
  there. The engine's root is its path's first entry, not an `isRoot` hook. Kept: geometry, camera and layout
  utilities. plugin-canvas's `readViews`/`writeViews` keep their names (they read and write the canvas content records
  as render lists). **Parity:** 3D draws its document through `Viewport3D` with no View model and no draw state of this
  kind; nothing to retire there. Cost if wrong: a host that drew a bare store passes a document instead.
- **R-80 (2026-10-30, user decision, G.1): two packages, split by role, not by dimension.** react-ui-canvas is the
  surface, react-ui-canvas-editor (new, private) the editor application; react-ui-scene is removed; 2D and 3D share
  both (react-ui-canvas SPEC.mdl D-37).
- **R-81 (2026-10-30, agent, G.1): the 3D runtime is behind `/3d` and `/io`.** `/3d` is `src/three` (renderer,
  manifold solids, labels, `Scene3DView`), `/io` is `src/three/io`; the `/scene` subpath is removed. Babylon and
  manifold-3d are react-ui-canvas dependencies. `src/lift` (`liftScene`, `camera2DTo3D`) stays in the root and imports
  the renderer's `Viewport` type only. Rejected: a root that exports the renderer. Cost if wrong: one more subpath to
  merge back.
- **R-82 (2026-10-30, agent, G.1): the direction is checked by lint and a test.** `.oxlintrc.json` gives
  react-ui-canvas `no-restricted-imports` on `@dxos/react-ui-canvas-editor(/*)`; `src/entries.test.ts` walks the
  value imports of the root, `/headless`, `/motion`, `/generator-worker` and `/testing` and fails on @babylonjs,
  manifold-3d or the editor, and checks no source file or manifest names the editor. The editor package gets
  `folder-barrel-imports`. Cost if wrong: none.
- **R-83 (2026-10-30, agent, G.1): the old 2D shell moves, it does not die.** `Canvas.Root` (the engine root) stays in
  react-ui-canvas with a new `shell` slot (default: a plain frame); its bars and inspectors become
  react-ui-canvas-editor's `CanvasEditor` (`CanvasEditor.Root` = `Canvas.Root` + an inspector-dock shell; the bars as
  `CanvasEditor.Tools` etc.). Kept because the e2e suites (scene, create, demo, lattice specs) and plugin-canvas's
  `DataFlowView` sample still drive it. Parked: port those onto `SceneEditor` and delete `CanvasEditor`. Cost if
  wrong: one shell to delete later.
- **R-84 (2026-10-30, agent, G.1): `Scene2DView` is 2D only.** Its `renderer: '3d'` option is dropped (it imported the
  renderer into the root); the story composes `liftScene` with `/3d`'s `Scene3DView`. No consumer used the option.
- **R-85 (2026-10-30, agent, G.1): the viewport contract and `sampleDocument` are the surface's.** `ViewportProps`,
  `ActiveTool`, `FaceSelection`, `ConstrainIntent`, `ConstrainContext` live in `model/viewport.ts`, `sampleDocument`
  in `model/sample.ts` (also on `/headless`); the editor imports them. Rejected: leaving them in the editor, which the
  engine would then import.
- **R-86 (2026-10-30, agent, G.1): where react-ui-scene's files went.** Surface: `canvas/kinds.ts` → `src/kinds`,
  `canvas/mode.ts` → `modes/constrain.ts`, `canvas/score.ts` → `modes/score.ts`, `canvas/graph.ts` →
  `modes/graph-layout.ts`, `three/*` → `src/three`, `three/lift.ts` → `src/lift`, `Scene2DView` → `components`,
  `Scene3DView` → `three`. Editor: `editor/*` → `src/dimensions`, `Graph2DView` → `src/views` (above `dimensions`, so
  no import cycle), `Scene3DEditor` → `components`, `testing` → `testing`. react-ui-canvas's own `editor/*`, panels,
  inspectors, Toolbar, StyleGrid, Breadcrumbs and playwright suites → react-ui-canvas-editor. SPEC-3D.mdl moves beside
  SPEC-2D.mdl as `org.dxos.ui.react-ui-canvas.3d`.
- **R-87 (2026-10-30, agent, G.1): `constrain2D` is in the root, not `/headless`.** The modes import the utilities
  barrel, so `/headless` would grow React-free but large; the root carries neither the editor nor Babylon (R-82), which
  is what plugin-canvas D-13 required of react-ui-scene's `/canvas` entry. Parked: a light headless mode rule for
  operations. Cost if wrong: operation handlers load the engine's React modules, as before.
- **R-88 (2026-10-30, user decision, G.2): one set of canvas surfaces.** Old drawings migrate when a space loads;
  every legacy surface and the hidden legacy variant are deleted; `SceneArticle` and `SceneStage` become
  `CanvasArticle` and `CanvasStage`, one set that picks 2D or 3D by config (plugin-canvas D-16, superseding D-14).
- **R-89 (2026-10-30, agent, G.2): the migration is a plugin module, not an ECHO migration.** plugin-canvas's
  `LegacyMigration` module activates on `ClientEvents.SpacesAvailable` and runs `migrateLegacyDrawings` once per space
  per session after `waitUntilReady`: migrate each current-revision scene drawing, reconcile copies two peers made
  (`CreatedFrom` with reason `migration`), restage animations, adopt a settings mode onto the layouts. Idempotent and
  logged; a failing drawing is skipped until the next pass. Rejected: `Migration.define` (all objects of one type; it
  cannot tell scene canvases from tldraw or excalidraw ones, nor create an object graph idempotently) and
  `Migration.defineTransaction` (runs every pass, starts an epoch, rewrites documents as forks). Cost if wrong: a
  space with many drawings pays one query per session (plugin-canvas D-17).
- **R-90 (2026-10-30, agent, G.2): the migration is the only reader of the View records.** `model/legacy-migration.ts`
  (was `migrate-scenes.ts`) reads them, through the registered content steps (`Migration.upgradeContent`) so a canvas
  that synced in unmigrated reads as they would write it. `createCanvas` and `CanvasBuilder` leave the model as
  `testing/legacy-drawing.ts`'s `makeLegacyCanvas` and `LegacyCanvasBuilder`, for the migration's tests and the
  parity tests that compare the Canvas builder with the legacy one.
- **R-91 (2026-10-30, agent, G.2): a newer plugin's canvas stays as it is, unopened.** A legacy canvas whose schema
  names a later revision is not migrated (its records may hold fields this plugin would drop) and, with the hidden
  variant gone, has no surface; the `newer-format` banner and its strings are removed. Cost if wrong: such a drawing
  shows the illustrator's no-variant fallback until the newer plugin is installed.
- **R-92 (2026-10-30, agent, G.2): operations take only a `Canvas`.** `canvasOf` loads what a `Canvas` reaches and
  fails with `DrawingDialectError` for anything else; `Apply` and `AddGenerator` no longer migrate first,
  `InspectGenerator` no longer reads legacy records, and `LegacyCanvasError` and `NewerCanvasError` are deleted.
  **Parity:** 2D and 3D Canvases go through the same `canvasOf`.
- **R-93 (2026-10-30, agent, G.2): the animator stages are `canvasStage2D` and `canvasStage3D`.** Both render
  `CanvasStage`; the 2D stage takes the legacy stage's row and ring layouts (`CANVAS_LAYOUTS`) and its
  centre/size/opacity script properties; the legacy stage and its targets are deleted. A shot staged on a legacy
  canvas is restaged by the pass (R-89) on the migrated root scene, its tracks at element paths. react-ui-canvas's
  `OPACITY_PATH`, `BASE_ANIMATABLE` and `nodeAnimatable`, kept for the legacy stage (R-68), are deleted. **Parity:**
  the 3D stage keeps its own layouts.
- **R-94 (2026-10-30, agent, G.2): the renames.** `containers/SceneArticle/*` → `CanvasArticle/` (`useSceneEditor` →
  `useCanvasEditor`, `SceneEditorHost` → `CanvasEditorHost`, `SceneEditCommands` → `CanvasEditCommands`),
  `SceneStage/*` → `CanvasStage/`, stories titled `plugins/plugin-canvas/containers/CanvasArticle` and `CanvasStage`.
  `CanvasArticle` and `CanvasCard` pick the 2D or 3D config by the open scene's dimension (plugin-canvas D-18).
- **R-95 (2026-10-30, agent, G.2): `constrain2D` is on `/headless` (supersedes R-87).** The modes' React references
  were type-only in effect; making them `import type` frees the mode rule of React, so `/headless` exports
  `constrain2D` and every plugin-canvas operation imports react-ui-canvas through `/headless` only. `entries.test.ts`
  now fails if `/headless` reaches a `.tsx` module or a React package (plugin-canvas D-19).
- **R-96 (2026-10-30, agent, G.2): the Architecture samples build `Canvas`es.** `addCanvasDrawing` makes a `Canvas`
  (`makeCanvas`, `CanvasLayoutBuilder.apply`, `setLayoutLattice`, `readonly` in settings); tones and drill frames are
  written through `editCanvasContent`. `/Architecture` exports `canvasDrawingSchemas`, `loadDrawingCanvas`,
  `readDrawingContent` and `editDrawingContent`, which plugin-debug's Fieldstone docs and stories-agent's ECHO flow
  and comment story use instead of writing legacy records.
- **R-97 (2026-10-30, agent, G.2): stories seed `Canvas`es.** `testing/canvas.ts`'s `addTestCanvas` seeds a new
  canvas through content records; the legacy article stories (Default, Test, Slide, ObjectView, Image) join
  `CanvasArticle.stories.tsx` beside `Canvas2D` and `Canvas3D`; `NewerFormat` is dropped (R-91). The legacy article's
  transparent panel on a slide is kept on `CanvasArticle`, so a slide still shows through a drawing.
- **R-98 (2026-10-30, agent, G.2): a late duplicate waits a session.** A copy another peer's pass made that syncs in
  after this session's pass is folded by the next session's pass, not live. Cost if wrong: two canvases for one
  drawing until a reload; the drawing points at one of them throughout.

## Global Constraints

- One PR (decision 9): dxos/dxos#14282. Basics first, then tests and storybooks for review (Phase F).
- 2D/3D parity on every task: shared behaviour and implementation; only the viewport and dimension geometry differ.
  Each task's **Parity** line states shared vs per-dimension.
- Every react-ui-canvas record field becomes a typed field of `Element2D` or `Layout2D` (decision 7) — no untyped
  `props` entries for known fields.
- Gestures (drag, resize, rotate, orbit, drag-to-create) stay in memory and commit one intent on release (decision 8).
- Styles: `Style2D` (CSS-like) and `Style3D` (material-like) are separate; one mechanism resolves them (decision 6).
- Cameras are per-viewer view state (D-47); a scene's `camera` is the authored view only.
- No compatibility shims or re-exports when code moves; update every import.
- No casts to silence types (`as any`, `as unknown as`, `!`).
- Workspace deps `workspace:*`; never bump the catalog (`pnpm-workspace.yaml` must not change).
- Tests: `pnpm --filter <pkg> exec vitest run --project=node <file>`; typecheck `npx tsc --noEmit -p tsconfig.json` in
  the package (rebuild a dependency with `moon run <pkg>:build` when a consumer reads stale dist); lint `npx oxlint`;
  format `npx oxfmt` before every commit; commit by pathspec.
- Storybook: the session's own server on a free port (`AGENTS.md`, "Long-running servers"); restart it (by the PID
  on that port, `moon run storybook-react:serve-nodeps -- --port=<port>`) after deleting or renaming story files.
- Never touch `tools/autocue/showcase/echo3d/*`.

## Where the expectations don't hold

What I checked: every schema in react-ui-canvas `src/model/types.ts`, the projection models in
`src/engine/projections/{constrained,dynamic,lattice}.ts`, plugin-canvas `model/image-node.ts` and `model/handler.ts`
(`SceneHandler`, the diagram → canvas translation), `@dxos/animation` `Timeline`, and every type and command in
`@dxos/diagram` `src/scene.ts`, against `@dxos/scene` `Scene.ts`. With decisions 12–15 (the element base is
react-ui-canvas's current schema) most earlier gaps close. What remains:

1. **Resolved — plugin kinds (decision 13).** Plugin kinds extend the base as today
   (`Schema.Struct({ ...elementBase, type: Literal('class'), … })`, e.g. plugin-uml `ClassNode`, plugin-canvas
   `ImageNode` at `plugins/plugin-canvas/src/model/image-node.ts:17`, the compute shapes); the layout store validates
   the base and preserves unknown fields; the kind registry validates each kind's fields.
2. **Accepted, not mechanical — constrained and dynamic models (decision 14).** `ConstrainedModel {nodes,
constraints}` (`engine/projections/constrained.ts:36-44`) and `GraphModel {nodes, edges}` + `Overlay.positions`
   (`engine/projections/dynamic.ts:69-77`) are normalised onto elements; the projections change (Phase D).
3. **Resolved — one animation system (decision 16).** The canvas timeline (`model/timeline.ts`) is retired; 2D
   timelines migrate into animator shots (Task A.5); a shared Timeline panel (Task B.7) edits shots in both dimensions.
4. **Resolved — diagram object frames (decision 18).** Each `WorldObject` (`scene.ts:289-307`) becomes a composite
   (its elements in local units = the object's own coordinates) placed by one `instance` element carrying `center` =
   `origin`, `scale`, and `z` = `index`; `MoveObject` moves the instance. plugin-canvas `SceneHandler`'s flattening
   (`handler.ts:206-541`) is dropped. Sharing rule (agent call): one composite per diagram object; objects share a
   composite only when the source declares reuse (a `.dx` scene `model`/`object` placed by several elements);
   structural de-duplication is deferred. The SVG renderer and both viewports draw parts through the instance
   transform (strokes and text scaled); the corpus metric gate confirms identical diagrams.
5. **Resolved — one 2D style vocabulary (decisions 19, 20).** `Style2D` = `NodeStyle` + `lineStyle: 'sketchy'`,
   `pattern`, `weight`; diagram `color`/`fill`/`stroke`/`weight` map onto it (DSL mapping below) and disappear from
   elements, so diagram-styled elements take catalog styles. Pending user override: the added `black`/`white` hues
   (decision 20).
6. **Accepted, not mechanical — diagram arcs and free curves (decision 14).** `SceneHandler` has no case for `line`,
   `curve` or `arc` (`handler.ts:314-441` handles rect/diamond/triangle/ellipse/circle/text/portal/arrow), so today
   they never reach the canvas; react-ui-canvas's `DiagramShape` is `Box|Circle|Text|Portal` (`types.ts:375`). New
   types and 2D draw code are needed (Task C.1).
7. **Resolved — 3D renames and groups (decisions 12, 17).** 3D adopts `type`/`z`/`source`/`target`; 3D groups become
   composites placed by `instance` elements and the ring/grid arrangers move onto composites; `members`/`arrange` are
   removed; the `.dx` scene statements keep their text (reader/printer change only). Task A.4.

Behaviours: nothing found that can't be shared. Projection-owned positions exist only in 2D today; the contract keeps
them as an optional `config.constrain` hook.

## Canvas data mapping

With decision 12 the mapping is near-identity: react-ui-canvas records become `@dxos/scene` elements **by copy**. Only
these change: **R** = rename; **S** = structural (the decided split); **N** = not mechanical. Everything not listed
copies as is (same name, same shape). Round-trip tests: Task A.3, one test per row group. The data-mapping tasks (0.1,
A.1–A.4) change no engine behaviour; engine changes are confined to Phases C and D.

| Record (`types.ts`)                                                                                                                 | Field(s)                                                                                                                                                                   | New home                                                                                                                                |     |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --- |
| **View** (`:678`)                                                                                                                   | `id`                                                                                                                                                                       | `Layout2D.key`                                                                                                                          | R   |
|                                                                                                                                     | `nodes` + `links`                                                                                                                                                          | `Layout2D.elements` (one map; a link is an element with `source`/`target`)                                                              | S   |
|                                                                                                                                     | `name`, `layers`, `anonymous`                                                                                                                                              | copied onto `Layout2D`                                                                                                                  | —   |
|                                                                                                                                     | `kind: composite`                                                                                                                                                          | `Model2D.objects[id]` with `parts` = that layout                                                                                        | S   |
| **Node / link base** (`:171`, `:560`)                                                                                               | `id`, `type`, `z`, `locked`, `layer`, `label`, `text`, `ports`, `portsPerSide`, `exposed`, `center`, `size`, `rotation`, `source`, `target`, `ends`, `connector`, `points` | copied (shared base; geometry on `Element2D`)                                                                                           | —   |
|                                                                                                                                     | `class`                                                                                                                                                                    | `style` (named style reference)                                                                                                         | R   |
|                                                                                                                                     | `style` (`NodeStyle`/`LineStyle`)                                                                                                                                          | `overrides: Partial<Style2D>`                                                                                                           | R   |
| **NodeStyle** (`:140`) — extended (decision 19): `lineStyle` + `sketchy`, `pattern`, `weight`; hues + `black`/`white` (decision 20) | all fields                                                                                                                                                                 | `Style2D` (= `NodeStyle`)                                                                                                               | —   |
| **Built-in node types** (rect, ellipse, cloud, polygon, polyline, note, view, instance, path, diagram, generator)                   | own fields (`params`, `points`, `scene`, `link`, `composite`, `overrides`, `fit`, `d`, `viewBox`, `element`, `heading`, `generator`, `seed`)                               | copied; each type keeps its schema (`Schema.Struct({ ...elementBase, type, … })`)                                                       | —   |
| **view / instance**                                                                                                                 | `scene`, `composite`                                                                                                                                                       | `object` → the composite model object; instance gains `center`/`scale`/`rotation`/`fit` (decision 18; portal views keep `fit: 'frame'`) | S   |
| **Plugin kinds** (image, UML class, compute shapes)                                                                                 | own fields                                                                                                                                                                 | copied; schemas registered in the kind registry (decision 13)                                                                           | —   |
| **Layer** (`:625`)                                                                                                                  | `id`, `name`, `z`, `hidden`                                                                                                                                                | copied into `Layout2D.layers`                                                                                                           | —   |
| **StyleClass** (`:525`)                                                                                                             | `id`, `name`, `style`                                                                                                                                                      | `Model2D.styles[id] = { name, ...style }`                                                                                               | S   |
| **Lattice** (`utils/lattice.ts:15`)                                                                                                 | `LatticeSpec`                                                                                                                                                              | `Layout2D.lattice`                                                                                                                      | —   |
| **Constrained** (`constrained.ts:41`)                                                                                               | `nodes`, `constraints`                                                                                                                                                     | `Layout2D.constraints`; nodes derived from elements                                                                                     | N   |
| **Dynamic** (`dynamic.ts:69`)                                                                                                       | `edges`, `Overlay.positions`                                                                                                                                               | link elements; element centers                                                                                                          | N   |
| **Timeline** (`model/timeline.ts`)                                                                                                  | all                                                                                                                                                                        | an animator `Shot` over the migrated scene; keys rewritten to element paths (Task A.5)                                                  | S   |
| **Canvas settings**                                                                                                                 | all                                                                                                                                                                        | `Canvas.settings` (unchanged); `theme`/`styleSet` choose the default `StyleCatalog`                                                     | —   |

**3D (decision 12):** `@dxos/scene`'s `kind`→`type`, `order`→`z`, `from`/`to` `Binding`→`source`/`target` `Endpoint`,
shared `Style` tokens → `overrides: Partial<Style3D>`, groups (`members`/`arrange`) → composites + `instance` (decision 17). Task A.4.

## Diagram DSL mapping

Only the output target changes. Grammar changes: **none** (the `.dx` text is unchanged; the scene-statement
reader/printer map `kind`/`from`/`to`/groups onto `type`/`source`/`target`/composites). `DSL.compile`'s result type
changes (`ParseResult.commands` → `{ document, layout, intents }`).

| `@dxos/diagram` (`scene.ts`)                                                         | → `@dxos/scene`                                                                                                                                                               |                 |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `WorldObject {id, origin, scale, index, ref, elements}` (`:289`)                     | composite `Model2D.objects[id]` (its `parts` = the elements, local units) + one `instance` element `{ object: id, center: origin, scale, z: index }`; `ref` → the portal link | M (decision 18) |
| `Box rect\|diamond\|triangle\|ellipse {x, y, w, h, rotation, text, corners}` (`:68`) | part: `rect`/`ellipse` or `diagram` node (`element` = shape) with `center`/`size` from x, y, w, h; `label` = text                                                             | M               |
| `Circle {cx, cy, r, text}` (`:85`)                                                   | part: `ellipse` with `size` = 2r                                                                                                                                              | M               |
| `Text {x, y, w, text}` (`:137`)                                                      | part: `diagram` text node (or caption/heading on its owner, as today)                                                                                                         | M               |
| `Portal {x, y, w, h, ref, text}` (`:267`)                                            | part: `view` node, `link` = DXN, `fit: 'frame'`                                                                                                                               | M               |
| `Arrow {from, to, start, end, text, head, tail, relation}` (`:208`)                  | link: `source`/`target` `{node: object/element, port}` or `{point}`; `ends`; `connector {relation, head, tail, route, caption}`; `label`                                      | M               |
| `Polyline`, `Curve`, `Arc` (`:97-136`)                                               | **new** part types + 2D draw code                                                                                                                                             | N (6)           |
| `fill` none / solid / tint / pattern                                                 | `fill: false` / `fill: true, tone: 1` / `fill: true, tone: 3` / `fill: true, pattern: true`                                                                                   | M               |
| `stroke` sketchy/solid/dashed/dotted                                                 | `lineStyle` (incl. `sketchy`)                                                                                                                                                 | M               |
| `weight` s/m/l/xl                                                                    | `weight`                                                                                                                                                                      | M               |
| `color` red/orange/green/blue/violet                                                 | same hue                                                                                                                                                                      | M               |
| `color` light-red/light-green/light-violet                                           | red/green/violet + lighter tone                                                                                                                                               | M               |
| `color` light-blue / yellow / grey                                                   | `sky` / `amber` / `neutral`                                                                                                                                                   | M               |
| `color` black / white                                                                | new hues `black` / `white` (decision 20, pending override)                                                                                                                    | M               |
| element `id`                                                                         | `dsl: { object, element }`; part id = element id within the composite                                                                                                         | M               |
| `UpsertObject` (`:317`)                                                              | `ModelIntent` define/update the composite + `create`/`update` the instance, one `batch`                                                                                       | M               |
| `UpsertElements` (`:322`)                                                            | `ModelIntent` update of the composite's parts                                                                                                                                 | M               |
| `RemoveElements` (`:328`)                                                            | `ModelIntent` removing parts                                                                                                                                                  | M               |
| `RemoveObject` (`:334`)                                                              | `delete` the instance (+ remove the composite when unused)                                                                                                                    | M               |
| `MoveObject {origin}` (`:339`)                                                       | `update` the instance's `center`                                                                                                                                              | M               |

## Shared editor contract

| Item                                                 | Shared / per-dimension                              | Why (per-dimension items only)                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Components**                                       |                                                     |                                                                                                                             |
| `SceneEditor.Root` (store, roles, lock, keyboard)    | shared                                              |                                                                                                                             |
| Viewport host (`SceneEditor.Viewport`)               | shared host; `config.viewport` per-dimension        | Drawing differs: SVG/DOM vs Babylon.                                                                                        |
| Tool rail                                            | shared                                              |                                                                                                                             |
| Actions bar                                          | shared                                              |                                                                                                                             |
| Camera bar                                           | shared; `config.camera` per-dimension               | Pan/zoom vs orbit/zoom maths.                                                                                               |
| Display panel                                        | shared; `config.display` per-dimension              | Grid kinds and guides differ (lattice guides are 2D-only).                                                                  |
| Inspector panel (dock/float)                         | shared                                              |                                                                                                                             |
| Properties section                                   | shared; `config.propertyForm` per-dimension         | Geometry fields differ (size vs scale; ° vs Vec3).                                                                          |
| Views, Objects, Layers, Styles sections              | shared                                              |                                                                                                                             |
| Context menu                                         | shared                                              |                                                                                                                             |
| **Behaviours**                                       |                                                     |                                                                                                                             |
| Selection (click, shift-click, marquee, drill-in)    | shared                                              |                                                                                                                             |
| Cut / copy / paste / duplicate (`.dx`, lift/flatten) | shared                                              |                                                                                                                             |
| Undo / redo (canvas-session, field-level inverses)   | shared                                              |                                                                                                                             |
| Lock (read-only)                                     | shared                                              |                                                                                                                             |
| Roles (card/section/slide)                           | shared                                              |                                                                                                                             |
| Keymap, Cmd-drag hand                                | shared                                              |                                                                                                                             |
| Create tools select on elements; drag-to-size        | shared rule; gesture per-dimension                  | 2D sweeps a box; 3D sweeps a base then a height.                                                                            |
| Snap                                                 | shared toggle; `config.geometry.snap` per-dimension | Grid px vs world units/15°/0.1.                                                                                             |
| Styles (`resolveStyle`, catalogs)                    | shared mechanism; `config.styles` per-dimension     | `Style2D` vs `Style3D` contents.                                                                                            |
| **Pluggable (`DimensionConfig`)**                    |                                                     |                                                                                                                             |
| `viewport`                                           | per-dimension                                       | Rendering and picking engines differ.                                                                                       |
| `tools`                                              | per-dimension list, shared categories               | Each dimension has its own shapes (rect/ellipse vs cube/sphere) and dimension-only tools (polyline, text vs extrude, face). |
| `geometry` (move/scale/rotate/snap/visible)          | per-dimension                                       | `Vec2` vs `Vec3` maths.                                                                                                     |
| `camera`                                             | per-dimension                                       | Camera models differ (`Camera2D` vs `Camera3D`).                                                                            |
| `display`                                            | per-dimension                                       | Grid kinds, guides.                                                                                                         |
| `sections` (extra)                                   | per-dimension                                       | e.g. 3D face info; 2D none beyond shared.                                                                                   |
| `propertyForm`                                       | per-dimension                                       | Geometry fields differ.                                                                                                     |
| `styles`                                             | per-dimension                                       | `Style2D` vs `Style3D`.                                                                                                     |
| `constrain` (optional)                               | per-dimension                                       | Only 2D's lattice/constrained/dynamic modes rewrite moves today.                                                            |
| `commands` (extras)                                  | per-dimension                                       | 3D: join, subtract, import mesh, export STL; 2D: align/distribute.                                                          |

## Review Focus

0. **Diagram output unchanged:** after Phase 0 the illustrator corpus has identical metrics (crossings, bends,
   overlaps; `corpus.test.ts` snapshot unchanged; `moon run plugin-illustrator:render-diagrams` compared by metrics). Pinned by Task 0.3.

1. **Round-trip parity:** every built-in 2D node and link type (rect, ellipse, cloud, polygon, polyline, note, view,
   instance, path, generator, diagram; line, curve, spline, smart) survives react-ui-canvas record → `Element2D` → render
   → edit → store with no field lost. Pinned by Task A.3's corpus test.
2. **Drag smoothness:** a 2D drag of 200 elements and a 3D gizmo drag write ECHO once, on release. Pinned by Task C.2.
3. **Undo with a peer:** an undo after a peer edits another field of the same element keeps the peer's field. Pinned
   by Task B.3.
4. **Projections own positions:** in lattice/constrained/dynamic modes a move intent may be rewritten or refused; the
   viewport previews via `constrain` before release. Pinned by Tasks D.1–D.3.
5. **Consumer breakage:** nothing imports the retired `View`/`Intent`/`ViewStore` (Task E.6 grep gate), and compute,
   UML and code graphs render and edit. Pinned by Tasks E.3–E.5.

---

## Phase 0 — One DSL target (decision 11)

The `.dx` semantic statements (`diagram`/`node`/`edge`/`group`) and the layout engines currently produce
`@dxos/diagram` `Scene.Command`s (`UpsertObject`/`UpsertElements`/`RemoveElements`/`RemoveObject`/`MoveObject` over
`WorldObject`s of `Box`/`Circle`/`Polyline`/`Curve`/`Arc`/`Text`/`Arrow`/`Portal`, `common/diagram/src/scene.ts`);
`DSL.compile` returns `ParseResult { commands, problems, ranges }` (`dsl/parse.ts`). Phase 0 makes every engine emit
`@dxos/scene` `Layout2D` elements + model objects through one `LayoutIntent` batch, and moves every reader onto
`Layout2D`.

### Task 0.1: The canvas element base in `@dxos/scene`, diagram types included

**Files:**

- Create: `packages/common/scene/src/element.ts` (the shared `elementBase`, `Endpoint`, `Port`, `NodeStyle`/`Style2D`,
  the built-in 2D types and `diagram` types — moved from react-ui-canvas `src/model/types.ts`, names and shapes kept)
- Modify: `packages/common/scene/src/Scene.ts`, `src/index.ts`; react-ui-canvas `src/model/types.ts` re-imports them
  (no re-export left in react-ui-canvas)
- Test: `packages/common/scene/src/element.test.ts`

**Interfaces:**

- Produces: `elementBase` (react-ui-canvas `nodeBase` + `linkBase` fields; `class`→`style`, `style`→`overrides`),
  `Element2D` (union of the built-in types over `elementBase`), `dsl?: { object; element? }` on the base, new
  `diagram` element types `polyline`/`curve`/`arc` (divergence 6), the instance transform `{ object; center; scale?;
rotation?; fit?: 'none' | 'frame' }` (decision 18), `Style2D` = `NodeStyle` + `sketchy`/`pattern`/`weight` and the
  `black`/`white` hues (decisions 19, 20).
- **Parity:** the base is shared; 2D types are 2D; 3D adopts the base in A.4.

- [ ] **Step 1: Failing test** `test('the scene element base has every react-ui-canvas node and link field', …)`
      (property names of `nodeBase`, `linkBase`, each built-in type ⊆ the new schemas, with only `class`/`style` renamed);
      `test('a plugin kind extends the base and keeps its own fields through the layout store', …)`.
- [ ] **Step 2:** `pnpm --filter @dxos/scene exec vitest run --project=node src/element.test.ts` → FAIL.
- [ ] **Step 3:** Move the schemas. **Step 4:** PASS + scene and react-ui-canvas suites.
- [ ] **Step 5:** Commit `scene: the canvas element base, shared by both dimensions`.

### Task 0.2: Engines emit one `LayoutIntent` batch

**Files:**

- Modify: `packages/common/diagram/src/dsl/compile.ts`, `dsl/parse.ts` (`ParseResult`), `semantic-engine.ts`
  (`compile`), `sequence-engine.ts` (`solve` consumers), `uml-engine.ts` (`compile`), `mermaid-engine.ts`
  (`layout`, `compile`), `dsl/convert.ts`
- Test: `packages/common/diagram/src/dsl/compile.test.ts` (new), existing engine tests

**Interfaces:**

- Produces: `ParseResult = { document: SceneDocument; layout: string; intents: LayoutIntent[]; problems; ranges }`
  (ranges keyed by `dsl` identity); each engine's `compile` returns `LayoutIntent[]` (one `batch`) plus the model
  objects for portals/composites. A temporary test-only helper `commandsToIntents(commands)` exists only inside the
  equivalence test and is deleted in 0.5.
- **Parity:** 2D target (diagrams are 2D); the intent vocabulary is the shared one.

- [ ] **Step 1: Failing test** `test('the corpus compiles to Layout2D with the same geometry as the old commands',
…)`: for every `docs/diagrams/*.mmd` and every `.dx` in `src/testing/exemplars` + `plugin-illustrator` fixtures,
      compile both ways and assert element count, kinds, positions and routes equal (within 1e-6).
- [ ] **Step 2:** `pnpm --filter @dxos/diagram exec vitest run --project=node src/dsl/compile.test.ts` → FAIL.
- [ ] **Step 3:** Switch the engines' emission; the semantic/sequence/UML/mermaid placement and routing code is
      untouched — only the output stage changes.
- [ ] **Step 4:** PASS + full diagram suite (`pnpm --filter @dxos/diagram exec vitest run --project=node`).
- [ ] **Step 5:** Commit `diagram: engines emit Layout2D through one LayoutIntent batch`.

### Task 0.3: The SVG renderer and `.dx.svg` read `Layout2D`

**Files:**

- Modify: `packages/common/diagram/src/svg-file.ts` (`resolveScene` → `resolveLayout`), `dx-svg.ts` (payload =
  `{ format, document: SceneDocument, source }`; `extract` reads only the new payload),
  `svg-handler.ts`; `packages/plugins/plugin-illustrator/src/components/SceneSvg.tsx`
- Test: `dx-svg.test.ts`, `svg-file.test.ts`, `packages/plugins/plugin-illustrator/src/model/corpus.test.ts`

**Interfaces:**

- Produces: `SceneSvg` props `{ document: SceneDocument; layout: string }`; `renderSvg(doc, layout): Markup`, drawing
  composite parts through each instance's transform (`center + rotation·scale·local`, strokes and text scaled) and
  reading `Style2D` (diagram colours via decision 19's map).
- Consumes: 0.2's `ParseResult`.
- **Parity:** 2D renderer (the editor's 2D viewport, Phase C, is the interactive counterpart; both resolve styles
  through `resolveStyle` after A.2).

- [ ] **Step 1: Before-image:** run `moon run plugin-illustrator:render-diagrams` and
      `DX_RUN_MANUAL_TESTS=1 moon run plugin-illustrator:test -- src/model/corpus.test.ts`; save the renders to
      `temp/corpus-before/` (gitignored) and keep the committed snapshot.
- [ ] **Step 2: Failing test** `svg-file.test.ts`: `test('a Layout2D renders the same markup as the scene it
replaces', …)`; `dx-svg.test.ts`: `test('a .dx.svg payload carries the SceneDocument and imports back', …)`.
- [ ] **Step 3:** Implement. **Step 4:** PASS; `corpus.test.ts` passes with the snapshot unchanged; re-render and
      compare against `temp/corpus-before/` by **metrics** (crossings, bends, overlaps, the corpus snapshot) — identical metrics required; byte-identical SVG is not (element ids may change).
- [ ] **Step 5:** Commit `diagram: SVG rendering and .dx.svg on Layout2D`.

### Task 0.4: Illustrator operations and the canvas builder use `Layout2D` directly

**Files:**

- Modify: `packages/plugins/plugin-illustrator/src/operations/{draw,edit,read,convert,generate,score}.ts`,
  `src/commands/drawing/{render,export,import}.ts`, `src/model/drawing-file.ts`;
  `packages/plugins/plugin-canvas/src/model/{handler,builder,compiler}.ts`
- Test: `operations/convert.test.ts`, `commands/drawing/drawing.test.ts`, plugin-canvas `model/handler.test.ts`

**Interfaces:**

- Produces: `DrawingBuilder.apply(canvas, intents: LayoutIntent[])` (no `Scene.Command` translation); the `Draw`
  operation writes the compiled batch into the drawing's layout; `Read` prints `.dx` from `Layout2D`.
- **Parity:** the assistant's `.dx` path is the same for 2D and 3D scene statements.

- [ ] **Step 1: Failing tests:** `test('Draw writes the compiled Layout2D into the canvas', …)`,
      `test('render exports the same SVG as before', …)` (against 0.3's before-image), handler test without the
      command translation.
- [ ] **Steps 2–4:** FAIL → implement → PASS (plugin-illustrator, plugin-canvas suites).
- [ ] **Step 5:** Commit `plugin-illustrator, plugin-canvas: draw, render and build on Layout2D`.

### Task 0.5: Retire `@dxos/diagram`'s scene model as a data model

**Files:** Remove `Scene.Command`, `UpsertObject`/`UpsertElements`/`RemoveElements`/`RemoveObject`/`MoveObject`,
`WorldObject`, `Scene` and the command reducer from `common/diagram/src/scene.ts`; move shape geometry helpers still
needed by renderers/scoring next to them; `aesthetics.ts`, `score.ts`, `appeal.ts`, `diagnostics.ts`, `nudge.ts`,
`objective.ts`, `compact.ts`, `relations` read `Layout2D`/`RenderList2D`. Delete the 0.2 equivalence helper.

- [ ] **Gate:** `grep -rnE "Scene\.Command|UpsertElements|UpsertObject|RemoveElements|MoveObject" packages --include=*.ts --include=*.tsx`
      returns nothing; diagram, plugin-illustrator, plugin-canvas suites and `corpus.test.ts` pass with the snapshot
      unchanged; render-diagrams metrics match 0.3's before-image.
- [ ] Commit `diagram: retire the scene command model; diagrams are Layout2D`.

---

## Phase A — One data model (typed 2D, styles)

### Task A.1: `Layout2D` carries the View: layers, lattice, constraints

**Files:** Modify `packages/common/scene/src/Scene.ts`; test `src/layout2d.test.ts`.

**Interfaces:**

- Produces: `Layout2D = { key; name?; model?; elements: Record<string, Element2D>; layers?; anonymous?; styles?;
lattice?: LatticeSpec; constraints?: Constraint[] }`; the elements store validates the base and
  preserves unknown fields (decision 13); `KindRegistry` validates each kind's own fields.
- **Parity:** `Layout3D` gets the same `layers`/`styles` fields; `lattice`/`constraints` are 2D.

- [ ] **Step 1: Failing tests** `test('a View copies into a Layout2D with only the decided renames', …)` (corpus,
      Task A.3); `test('an unknown kind keeps its fields', …)`; `test('the registry rejects a bad field of a registered
kind', …)`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `scene: Layout2D carries the canvas View`.

### Task A.2: `Style2D`, `Style3D`, `StyleCatalog`, `resolveStyle`

**Files:**

- Create: `packages/common/scene/src/style.ts`, `src/style.test.ts`
- Modify: `src/Scene.ts` (remove the shared `Style`; `elementBase.style?: string (was `class`)`; `Element2D.overrides?:
Partial<Style2D>`; `Element3D.overrides?: Partial<Style3D>`; `Model<O, S>.styles`, `catalogs?: Ref<StyleCatalog>[]`;
  `Layout<E, S>.styles?: Record<string, Partial<S>>`), `src/index.ts`, `SPEC.mdl` (supersede D-14)

**Interfaces:**

- Produces:
  `Style2D` (fields of react-ui-canvas `styleFields`/`lineStyleFields`: hue, tone, fill, border, rounded, lineStyle,
  fontFamily, fontSize, align, opacity …), `Style3D` (color/hue+tone, metalness, roughness, opacity, glass, emissive,
  rounded), `class StyleCatalog` (ECHO, `org.dxos.type.scene.styleCatalog@0.1.0`: `{ name; dim; styles }`),
  `resolveStyle<S>(element: { style?: string; overrides?: Partial<S> }, layout: { styles?: Record<string,
Partial<S>> }, model: { styles: Record<string, S> }, catalogs: readonly { key: string; styles: Record<string, S>
}[], defaults: Record<string, S>): S`, `styleRef(catalog: string, key: string): string` (`'brand:warning'`).
- **Parity:** shared — the mechanism (`resolveStyle`, catalogs, references); per-dimension — the `S` schema.

- [ ] **Step 1: Failing tests** — `style.test.ts`:
      `test('resolution order: element overrides, layout, model, catalogs in order, defaults', …)` with distinct values
      per level asserting the nearest wins field by field; `test('a catalog reference names its catalog', …)` resolves
      `'brand:warning'` from catalog `brand` not `other`; `test('Style2D and Style3D are distinct schemas', …)` decoding a
      `Style3D`-only field (`metalness`) into `Style2D` fails.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS; scene suite; diagram suite (`.dx` reader/printer updated: `style=` names a style,
      `overrides` print as before).
- [ ] **Step 5:** Commit `scene: Style2D/Style3D, style catalogs and one resolver`.

### Task A.3: Round-trip corpus and the scene/2 migration on the final shape

**Files:**

- Modify: `packages/plugins/plugin-canvas/src/model/migrate-scenes.ts` (+test)
- Create: `packages/common/scene/src/testing/canvas-corpus.ts` (every built-in node/link type, layers, styles,
  lattice/constraint/dynamic models; timelines are covered by A.5)
- Test: `packages/plugins/plugin-canvas/src/model/migrate-scenes.test.ts`

**Interfaces:**

- Consumes: 0.1 base, A.1 `Layout2D`, A.2 styles. Produces: `legacyDocument(content): SceneDocument` emitting the final shape
  (styles → `Model2D.styles`, `class` → `style`, own style → `overrides`).
- **Parity:** 2D-only (legacy data is 2D).

- [ ] **Step 1: Failing test** `test('every corpus record round-trips through Element2D with no field lost', …)`:
      legacy content → `legacyDocument` → back through the 2D viewport's read model (`toRenderList2D`, Task C.1) equals the
      original records field by field (deep equal after normalising `z`→`order`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** PASS + plugin-canvas suite.
- [ ] **Step 5:** Commit `plugin-canvas: scene/2 migrates straight to the final Element2D shape`.

---

### Task A.4: 3D adopts the canvas base (decision 12)

**Files:** `packages/common/scene/src/{Scene,intent,model-intent,clipboard,hierarchy,validate,arrange,echo}.ts`,
`packages/common/diagram/src/dsl/scene-model.ts` (reader/printer), the exemplars, react-ui-scene `three/*` and
`components/*`, plugin-canvas scene stages.

**Interfaces:** `Element3D = elementBase & { center?: Vec3; scale?: Vec3; rotation?: Vec3; points?: Vec3[];
overrides?: Partial<Style3D> }`; `kind`→`type`, `order`→`z`, `from`/`to`→`source`/`target` `{node, port}`;
groups → composites + `instance` (decision 17) with the shared instance transform (decision 18; 3D `scale: Vec3`):
remove `members`/`arrange`, move the ring/grid arrangers onto composites, and map the `.dx` group text onto
composites. No aliases.

- [ ] **Step 1: Failing tests** — every `.dx` exemplar round-trips with the new names (text unchanged);
      `test('a 3D link binds by source/target endpoints', …)`; `test('a 3D group is a composite placed by an instance',
…)`.
- [ ] **Steps 2–4:** FAIL → rename across the listed files → PASS (scene, diagram, react-ui-scene, plugin-canvas suites).
- [ ] **Step 5: Browser:** Scene3D story and SceneStage still render and animate. Commit `scene: 3D adopts the canvas
element base`.

### Task A.5: Canvas timelines become animator shots (decision 16)

**Files:** plugin-canvas `model/migrate-scenes.ts` (+test); plugin-animator `types/Animation.ts` (shot creation helper).

**Interfaces:** `migrateTimeline(view: View, scene: Scene2D): Animation.Shot` — copies the canvas `Timeline`
(`@dxos/animation`) into a shot staging the migrated scene, rewriting each track's target from node id + node path to
element id + element path (e.g. `style.opacity` → `overrides.opacity`); the migration adds the shot to the space.

- [ ] **Step 1: Failing test** `test('a canvas timeline migrates into a shot over the migrated scene with element
paths', …)` (track count, durations, keyframes equal; targets rewritten).
- [ ] **Steps 2–5:** FAIL → implement → PASS (plugin-canvas, plugin-animator suites) → commit `plugin-canvas: canvas
timelines migrate into animator shots`.

## Phase B — The editor core (3D moves onto it first)

### Task B.1: `SceneEditor` store and `DimensionConfig`

**Files:**

- Create: `packages/ui/react-ui-canvas/src/editor/` — `store.ts`, `config.ts`, `index.ts`, `store.test.ts`
- Modify: `packages/ui/react-ui-canvas/src/index.ts` (export `SceneEditor`)

**Interfaces:**

- Produces:
  `type DimensionConfig<E, C, S> = { dim; viewport: ComponentType<ViewportProps>; tools: ToolDef[]; geometry:
GeometryOps<E>; camera: CameraOps<C>; display: DisplayOptions; sections: InspectorSectionDef[]; propertyForm:
Schema.Schema.Any; styles: StyleOps<S> }`;
  `type ViewportProps = { document: SceneDocument; scene: string; editing: string; selection: readonly string[];
tool: ToolDef; readonly: boolean; onSelect(ids: string[]): void; onIntent(intent: LayoutIntent): void;
onPreview(intent: LayoutIntent | undefined): void; onContextMenu(at: Point, target?: string): void }`;
  `createEditorStore(registry): EditorStore` with atoms `selection`, `tool`, `editing` (drill path), `face`
  (3D-only, ignored by 2D), `preview` (in-flight gesture, decision 8).
  `ToolDef = { id; icon; label; category: 'select' | 'transform' | 'create' | 'lock'; kind?: string; key? }`.
- **Parity:** all shared; `face` documented as dimension-specific state.

- [ ] **Step 1: Failing test** `store.test.ts`: `test('selection, tool and drill path are atoms the panels and
viewport share', …)`; `test('a preview never writes the document', …)` (set `preview`, assert the ECHO layout
      unchanged).
- [ ] **Steps 2–5:** FAIL → implement → PASS (react-ui-canvas suite) → commit `react-ui-canvas: SceneEditor store and
DimensionConfig`.

### Task B.2: One command table

**Files:** Create `src/editor/commands.ts` (+test). Absorb react-ui-canvas `utils/scene-menu.ts`
(`SceneCommands`, `commandMenuItems`) and plugin-canvas `SceneView3D` command callbacks.

**Interfaces:**

- Produces: `buildCommands(ctx: { store; document; config; history; clipboard; readonly }): CommandTable` with
  `Command = { id; label; icon; shortcut?; enabled: boolean; run(): void }` for undo, redo, cut, copy, paste,
  duplicate, delete, group, ungroup, make-object, plus `config`-supplied extras (2D: align/distribute; 3D: join,
  subtract, import mesh, export STL). Keymap derived from the table (one source for actions bar, context menu,
  shortcuts, app edit commands).
- **Parity:** shared table; extras per config.

- [ ] **Step 1: Failing test** `test('2D and 3D configs yield the same shared commands for the same state', …)`;
      `test('locked leaves only copy enabled', …)`; `test('the keymap is derived from the table', …)`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `react-ui-canvas: one command table for both dimensions`.

### Task B.3: History and clipboard in the core

**Files:** Move plugin-canvas `SceneArticle/canvas-history.ts` and `scene-clipboard.ts` into
`react-ui-canvas/src/editor/history.ts`, `clipboard.ts` (+tests moved); delete the originals.

**Interfaces:**

- Produces: `createHistory(canvasKey): History` — canvas-session stacks of inverse `LayoutIntent`/`ModelIntent`
  batches; remote edits skipped; field-level inverses (`writeFields`). `createClipboard()` — `.dx` text on the system
  clipboard + session fallback; lift/flatten across dims (`liftScene`/flatten).
- **Parity:** shared.

- [ ] **Step 1: Failing test** `test('undo after a peer edited another field keeps the peer field', …)` (Review
      Focus 3: two `Obj` writes, undo, assert peer field); existing clipboard tests move and still pass.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `react-ui-canvas: history and clipboard move into the core`.

### Task B.4: Panels as `SceneEditor` parts

**Files:** Create `src/editor/SceneEditor.tsx` (+stories later in F), generalising existing pieces in
`components/panels/*` (ToolsPanel/ToolRail, DisplayPanel, InspectorPanel), `Canvas/CanvasBars.tsx` (`CanvasActions`,
`CanvasCamera`, `CanvasDisplay`), `SceneContextMenu`.

**Interfaces:**

- Produces: `SceneEditor.Root`, `.Viewport`, `.Tools`, `.Actions`, `.Camera`, `.Display`, `.Inspector`,
  `.ContextMenu` (composite per the composite-components skill); role handling (card/section/slide: viewport only);
  lock; inspector dock (`useInspectorDock` moved from plugin-canvas). Display: theme picker selects the default style
  catalog; grid kind; snap toggle (both dims); guides only when `config.display.guides`.
- **Parity:** all shared; sections and display options from config.

- [ ] **Step 1: Failing test** `SceneEditor.test.tsx` (happy-dom): `test('both configs render the same regions', …)`
      (tool rail, actions, camera, display, inspector present by test id); `test('card role renders the viewport only',
…)`; `test('snap toggle is independent of the grid toggle', …)`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `react-ui-canvas: SceneEditor panels`.

### Task B.5: Shared inspector sections over the scene model

**Files:** Generalise `components/inspectors/*` (Properties, Views, Objects, Layers) to read `SceneDocument` +
store; add `Styles` section. Move plugin-canvas `inspectors-3d.ts`/`element-form.ts` logic into per-dimension
adapters in the configs.

**Interfaces:**

- Produces: `PropertiesSection` (form from `config.propertyForm`, style reference + overrides, vectors via
  `VECTOR_AXIS_LAYOUT`), `ViewsSection` (layout tree, drill-in, scenes list), `ObjectsSection` (model objects; place,
  make object, edit parts; config extras e.g. import mesh), `LayersSection` (hide/lock on `elementBase.layer`),
  `StylesSection` (model styles then catalogs; "new style from selection").
- **Parity:** shared components; adapters per config.

- [ ] **Step 1: Failing tests** per section (happy-dom): Views lists scenes and drills; Objects place emits a
      `create` with `object`; Layers hide removes elements from `config.geometry.visible`; Styles "new style from
      selection" emits a `ModelIntent` defining a style and an `update` setting `style`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit `react-ui-canvas: shared inspector sections incl. Styles`.

### Task B.6: 3D config and viewport on `SceneEditor`

**Files:**

- Create: `packages/ui/react-ui-scene/src/editor/config3d.ts` (+test), `Viewport3D.tsx`
- Modify: `components/Scene3DEditor/*` (becomes `Viewport3D`: render, pick, gizmos, face select, drag-to-create;
  emits intents/previews only); renderer applies `Style3D` via `resolveStyle`; CAD/Presentation become default
  `StyleCatalog`s.
- Modify: `packages/plugins/plugin-canvas/src/containers/SceneArticle/SceneView3D.tsx` → replaced by
  `<SceneEditor.Root config={config3d}>` in `SceneArticle`.

**Interfaces:**

- Produces: `config3d: DimensionConfig<Element3D, Camera3D, Style3D>`; `Viewport3D: ComponentType<ViewportProps>`.
- **Parity:** 3D viewport only; everything else shared.

- [ ] **Step 1: Failing test** `config3d.test.ts`: `test('gizmo drag previews in memory and commits once on
release', …)` (simulated drag: N `onPreview`, 1 `onIntent`); `test('Presentation and CAD are default style
catalogs', …)`.
- [ ] **Steps 2–4:** FAIL → implement → PASS (react-ui-scene, plugin-canvas suites).
- [ ] **Step 5: Browser:** SceneArticle `Scene3D` story — select, move/rotate/scale, create, face select, context
      menu, undo/redo, styles section, display panel; no console errors.
- [ ] **Step 6:** Commit `react-ui-scene: 3D runs on SceneEditor`.

---

### Task B.7: Shared Timeline panel (decision 16)

**Files:** Create `react-ui-canvas/src/editor/TimelinePanel.tsx` (+test); generalise plugin-animator's timeline
components where they exist rather than copying them.

**Interfaces:** `SceneEditor.Timeline` — lists the shots staging the open scene (query by `Shot.stage`), plays and
scrubs one (sampled through the dimension's stage, never written), keyframes the selected elements' animatable fields
and the camera into the shot's `Timeline`, and creates a shot when none exists.

- **Parity:** shared panel; sampling uses each dimension's existing animator stage (2D/3D).

- [ ] **Step 1: Failing tests** (happy-dom) `test('the panel lists the shots staging the open scene', …)`;
      `test('keyframing a selected element writes a track to the shot, not the layout', …)`; `test('with no shot,
keyframing creates one', …)`.
- [ ] **Steps 2–4:** FAIL → implement → PASS. **Step 5: Browser:** keyframe a 2D and a 3D element and play it in both
      SceneArticle stories. Commit `react-ui-canvas: shared Timeline panel over animator shots`.

## Phase C — The 2D viewport on intents

### Task C.1: 2D render list from `Layout2D`

**Files:** Create `packages/ui/react-ui-canvas/src/viewport2d/render-list.ts` (+test). Modify `SceneLayer` to draw
from `RenderItem2D` (resolved element + resolved `Style2D`) instead of `View` nodes/links.

**Interfaces:**

- Produces: `toRenderList2D(doc: SceneDocument, layout: string, registry: ElementKindRegistry): RenderList2D`
  (items with resolved objects, styles, ports, routed links); `ElementKindRegistry` replaces `NodeRegistry`
  (`kind → { name, icon, schema, render, fields, animatable }`).
- **Parity:** 2D-only render list; 3D already has `renderList`. Shared: object/style resolution.

- [x] **Steps:** failing test `test('the corpus renders every node and link type', …)` (count and kinds) → implement
      → PASS → commit `react-ui-canvas: 2D render list over Layout2D`. (R-66)

### Task C.2: 2D gestures emit intents; previews in memory

**Files:** Modify react-ui-canvas `hooks/canvas/*` (drag, resize, rotate, marquee, port-drag link, drag-to-size,
point edit) and `engine/controller.ts` to call `onPreview`/`onIntent` with `LayoutIntent`s; selection via
`onSelect`. Create `src/viewport2d/Viewport2D.tsx` (+test).

**Interfaces:**

- Produces: `Viewport2D: ComponentType<ViewportProps>`; `config2d: DimensionConfig<Element2D, Camera2D, Style2D>`
  (`src/viewport2d/config2d.ts`).
- **Parity:** shared gesture rules (click/shift/marquee/create-tool select, Cmd-drag hand, drag-to-size) via shared
  helpers already in `utils` (`pressSelects`, `isHandDrag`, `boundsFromPoints`); 2D-specific geometry.

- [x] **Step 1: Failing test** `test('a drag of 200 elements writes once on release', …)` (Review Focus 2: count
      ECHO writes via a recording layout proxy); `test('resize emits a scale intent at release', …)`. (R-67:
      `hooks/canvas/useDocumentStore.test.tsx`; a resize writes `size`.)
- [x] **Steps 2–5:** FAIL → implement → PASS → commit `react-ui-canvas: 2D gestures commit intents on release`.
      (R-67; the edits and previews through the mode, R-69.)

### Task C.3: 2D on `SceneEditor` in plugin-canvas

**Files:** Replace `SceneView2D.tsx` usage in `SceneArticle.tsx` with `<SceneEditor.Root config={config2d}>`;
`CanvasEditCommands`/`CanvasClipboardText` reduce to the core's app-command bridge.

- [ ] **Step 1: Failing test** (happy-dom, plugin-canvas): `test('a 2D canvas edits through LayoutIntent', …)`
      (create + move → `Layout2D` changed; no `View` store involved).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Browser:** SceneArticle `Scene2D` story at parity with the current 2D canvas (tools, handles, links,
      portals drill-in, layers, styles, context menu, undo).
- [ ] **Step 6:** Commit `plugin-canvas: 2D runs on SceneEditor`.

---

## Phase D — Modes on the shared model

### Task D.1: Lattice

**Files:** Port `engine/projections/lattice.ts` to a `LayoutIntent` rewriter: `latticeConstrain(layout: Layout2D,
intent: LayoutIntent): LayoutIntent | undefined`; config2d selects it when `layout.lattice` is set.

- [x] Failing test `test('a move lands on whole lattice cells', …)` (port the existing lattice tests) → implement →
      PASS → commit `react-ui-canvas: lattice mode on Layout2D`.

### Task D.2: Constrained and dynamic

**Files:** Port `constrained.ts` and `dynamic.ts` (their models are `Layout2D.constraints` / `graph`, A.1).

- [x] Failing tests ported from `constrained.test.ts`/`dynamic.test.ts` (solver re-places after a move; renaming the
      layout keeps the model) → implement → PASS → commit `react-ui-canvas: constrained and dynamic modes on Layout2D`.
      Dynamic done (R-11); constrained wired through a `layout` intent that writes `Layout2D.constraints` in the same
      batch as the positions (R-15).

### Task D.3: Scored

**Files:** The scoring utilities read `RenderList2D`.

- [x] Failing test `test('the score over a Layout2D equals the score over the corpus', …)` → implement → PASS →
      commit `react-ui-canvas: scored mode on Layout2D`.

---

## Phase E — Retire the split and move consumers

### Task E.1: Delete the adapters

Delete plugin-canvas `model/layout-writer.ts`, `canvas-content.ts`, `layout-store.ts`'s View binding,
`SceneArticle/SceneView2D.tsx`, `SceneView3D.tsx`, react-ui-scene `canvas/adapter.ts` View mapping; move their still
needed tests to the new modules. Commit `plugin-canvas: remove the View adapters`.

- [x] `SceneView2D`/`SceneView3D` → one `SceneArticle` host (R-16); the 2D card on `Scene2DView` (R-20); named
      styles over `Layout2D` (`named-styles.test.ts`). Kept: `canvas-content`/`layout-writer` (R-17), the adapter
      (R-18); `layout-store` goes in E.2 (R-19).

### Task E.2: plugin-canvas operations, import and samples

(The builder and handler moved in 0.4.) `operations/apply.ts`/`patch*.ts`, `import/tldraw*`, samples and stories
build `Layout2D` + intents. Failing test per operation (`Apply` creates elements in the open layout; tldraw import produces
`Element2D`s) → implement → PASS → commit `plugin-canvas: operations and conversion on Layout2D`.

- [x] `Apply`/`Patch` on `LayoutIntent`s over every layout (R-30); `layout-store` gone (R-31); tldraw to `Element2D`s by
      create intents (R-32); generators by intent (R-33); the mode from the layout via `constrain2D` (R-34).

### Task E.3: react-ui-canvas-compute and plugin-conductor (decision 10)

Compute shapes become element kinds in an `ElementKindRegistry`; `scene/echo-store.ts` and `scene/projection.ts`
use `Layout2D` + intents; `CanvasBoard` renders `SceneEditor` with a compute config (its own tools and sections).
Failing tests ported from `scene.test.ts`, `echo-store.test.ts`, `createComputeGraph.test.ts` → implement → PASS;
browser-check the compute stories and plugin-conductor's board; commit `react-ui-canvas-compute: compute board on the
shared model`.

- [x] Board read and written as a `LayoutRecord2D` (R-21); compute kinds in `KindRegistry` (R-22); `ComputeBoard` on
      `SceneEditor` with the compute config (R-23, R-28) in the stories and plugin-conductor (R-27).

### Task E.4: plugin-uml

`ClassNode` becomes an element kind (`ElementKindSpec` replaces `NodeDefSpec`; `nodeBase` fields → `Element2D`);
failing test `ClassNode.test.ts` updated → PASS; story check; commit `plugin-uml: class shapes as element kinds`.

- [x] `ClassNode` over `Element2D` in `ClassNode.kinds` (R-40); `ElementKindSpec` + `kindNodeDef` for plugin kinds
      (R-41); the 2D viewport lowers and lifts kind fields (R-42); the story on `SceneEditor` (R-43); 2D-only (R-44).

### Task E.5: plugin-code and small consumers

plugin-code graphs (`DefinitionGraph`, `ChangelogGraph`, `SpecModel`) build `Layout2D` with `lattice`; plugin-debug,
plugin-code-graph, react-ui-scene `Scene2DView` updated; tools/autocue unchanged (utilities only). Tests per package
→ PASS; commit `plugins: code, debug and graph views on the shared model`.

- [x] Graphs as dynamic `Layout2D`s on `Graph2DView` (R-50, R-51), with a capabilities gate on the 2D viewport (R-52);
      `FeatureCanvas` too (R-53); no history (R-54); plugin-debug, `Scene2DView` and autocue unchanged (R-55); what the
      gate still finds (R-56).

### Task E.6: Remove the old model

Delete react-ui-canvas `model/types.ts`'s `View`/`Node`/`Link`/`Intent`, `model/timeline.ts` (`sampleView`,
`sampleCamera`, the per-View timeline; decision 16), `model/store.ts` (`ViewStore`,
`createMemoryStore`), `model/intent.ts`, engine projection plumbing that only served them; keep geometry/camera/layout
utilities.

- [x] **Gate:** `grep -rnE "\b(ViewStore|createMemoryStore|reduceIntent|withLegacyView)\b|type Intent\b" packages --include=*.ts --include=*.tsx`
      returns nothing outside migration code (only plugin-lighthouse's unrelated `type Intent`).
- [ ] Every package's tsc/lint/tests pass (`MOON_CONCURRENCY=4 moon run :test -- --no-file-parallelism` in the
      background); the touched packages pass from source.
- [x] Commit `react-ui-canvas: retire the View model, Intent and ViewStore`.
- [x] Legacy drawings read only through the migration (R-61, R-62, R-63, R-64); tldraw to `Element2D`s (R-60).
- [x] The engine timeline retires; the end card plays a shot (R-68).
- [x] `Intent`, `reduceIntent` and the engine projections (R-69).
- [x] The View model and `ViewStore` (R-70).

## Phase G — Package split (R-80)

### Task G.1: react-ui-canvas is the surface; react-ui-canvas-editor is the application

Move every file of react-ui-scene, and react-ui-canvas's editor, panels, inspectors and playwright suites, with
`git mv` to the side R-80 puts it on (R-86); update every importer, manifest, tsconfig reference, story title
(`ui/react-ui-canvas-editor/...`) and the changeset group; no re-exports.

- [x] react-ui-canvas: `/3d` and `/io` entries (R-81); `Canvas.Root` `shell` slot (R-83); `Scene2DView` 2D only
      (R-84); viewport contract and `sampleDocument` in `model` (R-85).
- [x] react-ui-canvas-editor: private package, `editor`, `dimensions`, `components` (incl. `CanvasEditor`), `views`,
      `testing`, `playwright`.
- [x] Dependency checks: lint rule and `src/entries.test.ts` (R-82).
- [x] react-ui-scene deleted; consumers (plugin-canvas, plugin-uml, plugin-code, plugin-code-graph, plugin-projects,
      plugin-conductor, plugin-animator, plugin-illustrator, react-ui-canvas-compute) import from the two packages.
- [x] Specs: react-ui-canvas SPEC.mdl D-37 to D-42; SPEC-2D.mdl and `docs/DESIGN.md` synced to the draw state (D-59,
      D-60); SPEC-3D.mdl D-20.
- [x] A headless mode rule: `constrain2D` on `/headless` (R-95, superseding R-87).
- [x] Parked: port the e2e suites and `DataFlowView` onto `SceneEditor` and delete `CanvasEditor` (R-83). Closed by
      H.4: `CanvasEditor` is kept as `SceneEditor`'s 2D alias, so its suites and the sample run on `SceneEditor`.

### Task G.2: plugin-canvas has one set of surfaces (R-88)

- [x] Legacy drawings migrate when a space loads (R-89, R-98); the migration alone reads View records (R-90, R-91);
      legacy surfaces, the hidden variant, the legacy stage and the operations' legacy branches deleted (R-92, R-93);
      `CanvasArticle`/`CanvasStage` renames (R-94); samples and stories on `Canvas` (R-96, R-97); plugin-canvas
      PLUGIN.mdl D-16 to D-19.

---

## Phase H — `SceneEditor` on aspects (Expectation 0, DESIGN.md §13.1)

`SceneEditor.Root` grew to 440 lines, owning most of `SceneEditor.tsx`'s 44 React hooks, behind one 28-field context
holding values that change per edit and per frame (`document`, `shown`, `display`, the camera percent). In 2D it keeps
its own selection, tool, drill path and camera beside the engine's atoms and syncs them both ways (`Viewport2D`'s sync
effects, `DrillSync`, `CameraSync`, `canvas-bridge.tsx`); the jumping camera bar was that duplication. Phase H gives it
`Canvas.Root`'s shape. One commit per task, each followed by the editor's unit tests, the plugin-canvas storybook
runner (CanvasArticle, CanvasCard) and a story check in the browser.

### Task H.1: One hook per aspect

- [x] Split the root into aspect hooks — Document (document, shown layers, open layout, intents, layers), Navigation
      (drill path, open, camera bar), Selection, Tools, Look (display, theme), History (undo, clipboard, command table)
      and Time (shots, Timeline) — each in its own module under `editor/aspects/`, each returning atoms and commands.
- [x] `SceneEditor.Root` composes them and provides them, as `Canvas.Root` does; each part reads only its aspect's hook
      (`useSceneDocument`, `useSceneNavigation`, …); `useSceneEditor` goes.
- Ruling (agent, 2026-10-31): the hooks return `{ atoms, commands }` from the start, over services built once, since a
  hook returning values would be rewritten in H.2; H.2 adds its tests. History is `useSceneCommands` (`commands.ts`):
  the command table holds undo with the clipboard and the edits, as every surface reads them as one table. Selection
  and Tools wrap the editor store's atoms until H.3 has the config supply them. `useEditorSelection` and
  `useEditorCommands` went with `useSceneEditor`. Root: 440 → 50 lines.

### Task H.2: Values never go in the context (§13.1 rules 1–2)

- [x] The services object is built once per editor: atoms, registries and command functions that read state when
      called. Per-edit values (the document, display, camera percent) become atoms parts subscribe to.
- [x] A test fails when a context value changes identity across an edit, and a story test counts panel renders across
      a scripted pan and asserts they do not grow (§13.2 phase 3).
- Ruling (agent, 2026-10-31): `aspects.test.tsx` failed against the one context (two values across one edit) and
  `PanRenders2D` against it too (a panel commit when the host stored the panned camera); both pass on the aspects.
  `PanRenders3D` passes either way, as 3D's host camera reached no panel before; it stays as the parity guard.

### Task H.3: The config supplies each aspect

- [x] `DimensionConfig` supplies the Navigation, Selection and Tools aspects. 2D's are the engine's own `CanvasAtoms`
      and `controller` commands, with no mirrored copy: the sync effects, `DrillSync`, `CameraSync` and
      `canvas-bridge.tsx` go. 3D's hold its own atoms behind the same hooks. `CameraOps` becomes the viewport's camera
      commands (`fit`, `actual`, `zoomBy`), so `cameraRequest` and `CameraOps.animated` go.
- [x] A unit test mounts the real `createConfig2D()` viewport under `SceneEditor` (none does today).
- Ruling (agent, 2026-10-31): `DimensionConfig.create(context)` builds a `Dimension` — the three aspects plus `Root`
  and `Viewport` — once per editor and per scene layout. 2D's `Root` is `Canvas.Root` round all the editor's parts,
  with the inspector frame as its `shell`, so the Properties form reads the canvas directly; its aspects are writable
  atoms over `CanvasAtoms`, and the camera bar and crumbs call the controller through a handle bound while the root is
  mounted (commands only, no state). Display aids (snap, axes, guides) still go one way from the host's display into
  the engine's atoms, as the look is the host's; the engine restores only the camera it opened with, so a host camera
  arriving later is not pushed. 3D and test viewports share `createViewDimension({ Viewport, camera })`, whose
  `CameraOps` are the old maths without `animated`. Selection, tool, drill path and face left `createEditorStore` for
  `createViewState`. `dimension2d.test.tsx` passed against the old wiring too: it is the guard for the rewire, not a
  RED test. The React compiler hoists a component's callback that captures only a factory's closure values to module
  scope, where they are undefined (`registry is not defined` in the browser, never in node tests); such callbacks
  live in the factory, which also fixes the context-menu handler H.1 had inline.

### Task H.4: One wiring per bar; `CanvasEditor` is `SceneEditor` in 2D

- [x] The bars and inspectors read the aspect hooks, so `CanvasBars.tsx` and `CanvasInspectors.tsx` stop duplicating
      `SceneEditor`'s parts.
- [x] `CanvasEditor` becomes `SceneEditor` with the 2D config (an alias over it, as decided by the user 2026-10-31);
      its stories, e2e suites and the `DataFlowView` sample keep working through it (closes G.1's parked item).
- Ruling (agent, 2026-10-31): `CanvasEditor.Root` is `SceneEditor.Root` over `createConfig2D({ standalone: true })`,
  so its root, inspector dock and aspects are the shared editor's; `CanvasEditor.tsx` moved to `dimensions/` (it needs
  the 2D config, and in `components/` it closed an import cycle with `editor/`). Its crumbs, camera bar and tool rail
  are `SceneEditor`'s, so `CanvasNavigation`, `CanvasCamera` and `CanvasTools` are deleted; the 2D path ends at an
  isolated composite, so a crumb leads back out of it. The plan's premise held for those three only: `CanvasActions`
  (create menu, layout, debug), `CanvasDisplay` (grid kinds, the theme's own grid, the lattice) and the four
  inspectors (restack, layer select/move/merge, object isolate/rename/duplicate and thumbnails) are the engine's
  richer 2D editors, which the shared parts do not model, so they stay as the alias's parts reading the engine hooks
  inside the shared root; porting them is follow-up work. `standalone` keeps the engine's shortcuts, undo, clipboard
  and context menu (`Dimension.shortcuts = false`, no `hostKeys`), as `CanvasEditor`'s hosts give no history or
  codec. The command table turns its clipboard commands off when the host gives no codec (`HostOffers.clipboard`),
  so a host without one never asks for the system clipboard. Host-driven `Canvas.Root` props (look, drift, view
  listener, refit) reach the 2D root through `Canvas2DHost`, and the engine's selection actions reach the inspector
  toolbar through `SceneEditor.Root`'s `useInspectorActions`. The e2e suites changed only in `scene.spec.ts`'s three
  tool ids (`palette-*` → `canvas.tool.*`); `lattice` snap-off, `scene` snap-on and the properties-labels tests fail
  before and after this task.

---

## Phase I — The 2D editor's own parts on the shared ones

H.4 left `CanvasActions`, `CanvasDisplay` and the four Canvas inspectors as `CanvasEditor`'s own parts, as the shared
parts did not model them. Phase I moves what they do into `SceneEditor`'s parts, so `CanvasEditor` has no part of its
own and `CanvasBars.tsx` and `CanvasInspectors.tsx` go (but `CanvasPropertiesForm`, 2D's Properties form). Whatever is
not 2D's engine alone is done on the document, so 3D gets it too; each task records what stays 2D's and why. Decided by
the user 2026-10-31: in this PR. One commit per task, each with its failing test first.

### Task I.1: The actions bar

- [x] The shared bar has the create menu (the config's create tools; a dimension that creates at the view's centre
      supplies `create`, else the menu picks the tool), and the dimension's own commands after the shared ones (2D:
      auto layout, debug), each with its enabled and pressed state as atoms.
- [x] A standalone 2D editor's engine runs the shared commands its host gives no history or codec for (undo, the
      clipboard, delete, group), through `Dimension.edits`, so the one bar, menu and inspector toolbar show its state.
- [x] `CanvasActions` goes.
- Ruling (agent, 2026-10-31): the create menu, auto layout and debug are the shared bar's in both dimensions. 2D's
  engine creates at the view's centre (`EditorTools.commands.create`); 3D has no create command, so its menu picks the
  kind's tool and the next click places it. Auto layout is 2D's alone (`Capabilities.layout`, a 2D engine solver), and
  debug is the standalone 2D editor's alone, as its overlay is a sample and e2e aid, not something Composer shows. The
  e2e ids change to the shared bar's (`scene-action-delete`, `scene-action-layout`, `scene-actions`); `ActionToolbar`
  went with `CanvasActions`. Test: `CanvasEditor.test.tsx` (RED: no shared bar in `CanvasEditor`).
- Ruling (user, 2026-11-13): the create menu goes from the shared bar, and `EditorTools.commands.create` with it. A
  shape is made with its tool, or dragged from the tools panel; the bar holds what acts on a selection.

### Task I.2: The display panel

- [x] Grid kinds (`EditorDisplay.gridKind`), the theme's own grid, and the lattice read from the open layout, so the
      guides toggle shows for a lattice alone. `CanvasEditor` holds its display as a host does.
- [x] `CanvasDisplay` goes.
- Ruling (agent, 2026-10-31): 2D offers lines and dots, the config's first (lines) drawn while the viewer picks none, so
  Composer's 2D look is unchanged; `CanvasEditor` starts from the look's own grid (`themeGridOf`), as the engine drew it
  for a host that picked none, and the shared panel no longer models "the theme's grid again" as its own state. The
  aids (snap, guides, axes) the panel shows are the engine's atoms (`Dimension.aids`), which its keys toggle too, and a
  toggle sets both them and the host's display; 3D has no engine aids and shows the host's. The lattice is read from
  the engine's open View, so its guides toggle shows for a lattice alone; a lattice is 2D's only. Test:
  `dimension2d.test.tsx` "the display panel offers dots and lines…" (RED: the shared panel offered lines alone).

### Task I.3: The inspectors

- [x] Layers: pick several, move, merge, on the document (both dimensions); the top pick is 2D's active layer.
- [x] Objects: duplicate on the model (both dimensions); a thumbnail from the dimension (2D draws the parts).
- [x] Views: a drag restacks a row among its siblings as one `reorder` intent (both dimensions).
- [x] Properties is the shared section; the inspector toolbar's group, ungroup and new class are the command table's.
- [x] `CanvasInspectors.tsx` goes but for `CanvasPropertiesForm`.
- Ruling (agent, 2026-10-31): the document carries every inspector edit it can (`movedLayers`, `mergedLayers`,
  `restackIntent`, `duplicateObject` in `scene-rows.ts`), so 3D has them too. A standalone 2D engine keeps its layers
  and composites itself, as no edit of either reaches its host as an intent; `Dimension.inspector` gives the shared
  Layers and Objects sections that engine state instead of the document's, the way `Dimension.edits` gives the
  commands. Object rename stays the engine's: a model object has no name of its own. The inspector toolbar is the
  shared editor's in every host (group and ungroup from the command table, then `inspector.selectionCommands`; 2D:
  New class), so Composer gains it too. The Views rows list in drawing order, so a drag restacks as it looks. Tests:
  `scene-rows.test.ts` "inspector edits on the document", `sections.test.tsx` "the inspector toolbar groups…",
  `CanvasEditor.test.tsx` "the shared Layers section writes the layers its engine keeps…" (RED: no helpers, no
  toolbar). The Objects menu's duplicate is not covered in happy-dom (the menu's item does not select there).

### Task I.4: A Neu shape with no hue is Neutral

- [x] 2D: a Neu shape with no hue takes Neutral's border and label in every variant and tone (it took a lighter label).
- [x] 3D: a Neu body with no hue was already Neutral's colour (`resolveHex`), now under test.
- [x] The style picker selects the swatch an unset hue draws as: Neutral in Neu, and Neutral for every 3D body.
- Ruling (user, 2026-10-31): a Neu box with no hue draws as Neutral everywhere, and the picker highlights Neutral. The
  picker's choice is derived (`shownHue`: the hue whose classes equal the unset ones), so a look whose unset hue draws as
  none of its hues still selects nothing; 3D says so outright (`StyleGridField3D`), as its swatches are 2D's classes.
  Tests: `style.test.ts` and `three/style.test.ts` "Neu without a hue", `StyleGrid.test.ts` "the swatch an unset hue
  selects" (RED: 2D's unset label differed; no `shownHue`).

### Task I.5: The 3D Library tool

- [x] `DimensionConfig.library` (`LibraryItem`: `id`, `label`, `icon`, `make`); the editor holds no assets.
- [x] The Library tool ends the rail's create group, also when the group folds; hidden when the list is empty or
      locked. A pick defines the object once (one undo step), then arms `place`.
- [x] plugin-canvas: `CanvasCapabilities.LibraryItem`, contributed with the three `MeshPresets` (Race car, Fire
      engine, Taxi) for 3D; `CanvasArticle` passes each dimension's items. 2D takes the option and has no items yet.
- Ruling (agent, 2026-10-31, for the user's request): the rulings above, recorded as SPEC D-56/D-57 and plugin-canvas
  D-20. Tests: `sections.test.tsx` library tests (RED: no tool), plugin-canvas `plugin.test.ts` "the library offers
  the three vehicle presets…" (RED: no capability), and the `CanvasArticle` Canvas3D story's play (pick Taxi, place it).

### Task I.6: Trusted publishers for the new public packages

- [x] Set up an npm trusted publisher for each package this PR makes public: `@dxos/scene`,
      `@dxos/react-ui-canvas-editor`, `@dxos/animation`, `@dxos/react-ui-animation` and `@dxos/plugin-animator`
      (`scripts/publish-package.mjs`, `npm-publishing` skill). Done 2026-11-01: the four new packages bootstrap-published
      at `0.0.0`, each trusted to `dxos/dxos` → `publish-all.yml`; `@dxos/react-ui-canvas-editor` already had it. The four new trusts
      are pending validation until a `publish-all.yml` publish before 2026-11-03 17:34 UTC.

---

## Phase J — The 2D and 3D editors in parallel

The audit of 2026-12-02 found the two editors already share `SceneEditor` and `DimensionConfig`, but name and place
their parts differently: the 2D editor is `CanvasEditor` and the 3D one has no name; the 3D interaction layer is
called `Scene3DEditor` and lives in the editor package, while 2D's lives in `react-ui-canvas`; 3D has a `CameraOps`
and 2D does not. Phase J makes each 2D part have a 3D counterpart of the same shape, name and package. One commit per
task, each verified by the package unit tests, a typecheck, the storybook runner and the e2e suites.

![The editors after Phase J: one naming rule, both interaction layers in react-ui-canvas](./diagrams/editor-alignment.dx.svg)

### Task J.1: One naming rule, `<Thing>2D` / `<Thing>3D`

- [x] Rename `CanvasEditor` to `Editor2D` and update its importers, including `docs/src/tile/ApiStory.tsx`, the
      docs api page and plugin-canvas `DataFlowView`.
- [x] Add `Editor3D`: `SceneEditor` over `config3d`, the 3D counterpart of `Editor2D`, with its default story at
      `components/3d/Editor3D`; `Editor2D`'s is `components/2d/Editor2D`.
- [x] Rename `dimensions/element-form.ts` to `element-form3d.ts`, beside `element-form2d.ts`.
- [x] Move `SNAP` out of `three/renderer.ts` into `three/snap.ts`.
- Ruling (agent, 2026-12-02): `Editor2D`'s files follow its name (`dimensions/Editor2D.tsx`, `components/Editor2D/`,
  `Editor2D.stories.tsx`), and the e2e story ids are `…-2d-editor2d--*`; the docs page keeps its route
  (`/canvas-editor/`) so links still resolve (docs SPEC D-381, SPEC-2D D-89). `Editor3D.Root` holds the display and
  camera itself, as `Editor2D.Root` does, opening on the scene's own camera and theme; history and codec pass through.
  The interaction layer's own story stays `components/3d/Scene3DEditor` until J.2 renames the component. The planned
  merge of `Tool3D` into `dimensions/tools3d.ts` is dropped: the modules already pair up (`tools2d.ts` maps an
  `ActiveTool` to react-ui-canvas's `Tool`, `tools3d.ts` to the interaction layer's `Tool3D`), and the merge would
  point the interaction layer at `dimensions/`, the wrong way for J.3, which moves `Tool3D` with it.

### Task J.2: "Editor" names only a whole editor

- [x] Rename `Scene3DEditor` to `Interaction3D` (with its folder, `Interaction3DProps` and the story harness): it is the
      pointer and key layer `Viewport3D` mounts, not an editor. Its stories file under `components/3d/Interaction3D`.
- [x] Name 2D's counterpart `Interaction2D` (`Canvas.Root` with `usePointerMachine`).
- Ruling (agent, 2026-12-02): `Interaction2D` is a name in the specs and docs, not an export (SPEC-2D D-90):
  `Canvas.Root` already has its importers, and a facade adding no behaviour would give one component two names.
  SPEC-3D's `component Scene3DEditor` becomes `component Interaction3D` (D-89); D-20 keeps the old
  name in `affects`, as the changelog is append-only. No e2e spec opened a `Scene3DEditor` story, so none changed.
- [x] Make the stories symmetric: each dimension has an `Editor<N>` folder (the whole editor) and an `Interaction<N>`
      folder (the bare layer's tool tests). `Interaction2D` gains Select, Create, Links and Move tests on bare
      `Canvas.Root`; `Editor3D` gains Readonly, Docked, Floating and a `Themes` group; the 2D-only groups file under
      `Editor2D`.
- [x] A 2D marquee changes the selection only on its release, as 3D's does (SPEC-2D D-91): a press on empty canvas
      cleared it as the box started, so Escape part way through lost it.
- Ruling (user, 2026-12-02): match 3D.

### Task J.3: The 3D interaction layer moves into `react-ui-canvas`

- [x] Move `Interaction3D` and its modules (aim, chain, create, erase, face, frame, gizmo, marquee, move, parts,
      reshape, sheets, target) with their tests into `react-ui-canvas/src/three`, beside `Scene3DView`. Its imports
      are `@dxos/scene`, `@dxos/react-ui-canvas`, `@dxos/ui-theme` and `@dxos/react-ui`, all of which
      `react-ui-canvas` already depends on, so the move adds no edge and closes no cycle.
- [x] `Viewport3D` stays in the editor as the adapter, since it reads `drillPath` and `toTool3D` from the editor.
- [x] This is new public API on `@dxos/react-ui-canvas/3d`: add a changeset and a `SPEC-3D.mdl` decision.
- [x] Update `generate-covent-garden.ts`; the interaction stories stay in the editor package, which has the fixtures.
- Ruling (agent, 2026-12-02): the modules sit in the subfolder `three/Interaction3D/`, since `three/` already has its
  own `erase.ts` and `parts.ts`; the folder's barrel adds `erase.ts` so the stories reach `freeIds`. Its imports of the
  package become relative (`../../utils`, `../../model`, `../../hooks`, `../../components`, and the
  `three/` modules by file, not the `three` barrel that now re-exports them). `generate-covent-garden.ts` keeps the
  output path J.2 gave it (`components/Interaction3D/stories/`): the City fixture it writes stays with the stories. SPEC-3D D-90.

### Task J.4: One dimension model

- [x] Add `camera2D: CameraOps<Camera>`, so both dimensions give `DimensionConfig.camera` the same operations
      (`fit`, `reset`, `zoom`, `percent`).
- [x] Extract the state source `createDimension2D` and `createViewDimension` each build (selection, tool, drill path,
      camera) as one interface. Open question: the 2D engine owns these atoms by design (bridged from `CanvasAtoms`
      so no state is held twice), so the interface must accept atoms it does not create.
- Ruling (agent, 2026-12-02): `DimensionConfig.camera` went in SPEC D-54, so the operations live beside each dimension
  instead: `dimensions/camera2d.ts` and `camera3d.ts` (moved out of `config3d.tsx`). 2D's camera bar keeps the engine's
  animated `fit`, `resetZoom` and `zoomBy`, which know its fit inset and fit mode, and reads its percent from
  `camera2D`. The open question is settled by making `ViewState`'s atoms read-only: `createViewState` still holds
  writable ones for 3D, and 2D fills the same type with its bridges over `CanvasAtoms` (its drill path is derived, so it
  could not be writable). `viewAspects(view)` builds the Selection and Tools aspects for both. The camera stays out of
  the view state: it is the host's (`DimensionContext.camera`) in both dimensions. SPEC D-64.

### Task J.5: 3D keys as a hook

- [x] Add `useSceneKeys3D` over `keyAction` (`model/keys.ts`), the counterpart of 2D's `useSceneKeys`, and replace the
      two inline `window` `keydown` listeners in the 3D interaction layer with it.
- Ruling (agent, 2026-12-02): the hook sits in `three/Interaction3D/` beside the layer (2D's is in `hooks/canvas/`, which
  the light entries load), holds both window listeners (Alt, and the held axis with its blur reset) and returns
  `actionOf`, which names a key on the scene by `keyAction` and drops one typed in a panel. What an action does stays in
  the layer, whose state it reads (a gesture under way, an opened element), as `useSceneKeys` decides it for 2D. The
  layer now matches the bindings rather than raw keys, so Escape, Delete and Backspace with the command key held no
  longer act, as in 2D. SPEC-3D D-91.

---

## Phase F — Tests and storybooks for review (decision 9)

### Task F.1: Storybooks per aspect, 2D and 3D side by side

Add/extend stories (each with numbered Test steps in the doc comment, `withTheme()`, translations):

- `SceneEditor` — `Scene2D`, `Scene3D`, `SideBySide` (both configs in one story).
- Panels — `Tools`, `Actions`, `Camera`, `Display` (grid kinds, snap, theme catalogs), `Inspector` (docked/floating).
- Inspector sections — `Properties`, `Views` (scenes list, drill-in), `Objects` (place, make object, parts),
  `Layers` (hide/lock), `Styles` (model styles, catalogs, new style from selection).
- Tools — select/marquee, hand/Cmd-drag, create (2D box, 3D base+height), link, transform, extrude/face (3D).
- Timeline — shots staging the open scene, keyframing, playback (2D and 3D).
- Editing — clipboard (copy/cut/paste/duplicate, 2D↔3D paste), undo/redo, context menu, lock.
- Modes — `Lattice`, `Constrained`, `Dynamic`, `Scored`.
- Roles — `Card`, `Section`, `Slide` (no chrome) for both dims.
- Consumers — compute board, UML class diagram, code graph.

### Task F.2: Play tests and e2e coverage

Storybook play functions for the editing stories (clipboard, undo, context menu, create, lock) run by
`moon run react-ui-canvas:test-storybook` and `plugin-canvas:test-storybook`; one Playwright spec in composer-app
opening a 2D and a 3D canvas, editing, reloading.

### Task F.3: Fresh whole-branch review

A fresh reviewer on the most capable model against this plan's Review Focus; one fix pass with RED→GREEN tests.

---

## Risks

1. **Data parity (Phase A):** react-ui-canvas records carry many type-specific fields; a missed field loses data on
   migration. Mitigation: with decision 12 the mapping is a copy plus two renames; 0.1's field-subset test and A.3's corpus round-trip pin it.
2. **Drag performance (C.2, B.6):** writing ECHO per pointer move would stutter. Mitigation: decision 8 — previews in
   atoms, one intent on release; C.2's write-count test.
3. **Undo with peers (B.3):** inverse intents could revert a peer's concurrent field edit. Mitigation: field-level
   inverses (`writeFields`) and the peer test; whole-document undo steps (Make object) are replaced by inverse
   `ModelIntent`s.
4. **Consumer breakage (Phase E):** compute, UML and code graphs depend on the old model. Mitigation: E.3–E.5 before
   E.6, and E.6's grep gate plus the full test sweep.
5. **Diagram corpus stability (Phase 0):** the illustrator corpus metrics and snapshots (`corpus.test.ts`) and the
   render-diagrams output must stay stable; only the output stage of the engines changes. Mitigation: 0.2's geometry
   equivalence test, 0.3's before/after renders, 0.5's gate.
6. **Composite transform in rendering (Phase 0, decision 18):** drawing diagram objects through instance transforms
   instead of baked coordinates must keep the corpus metrics identical (strokes/text scale with the instance).
   Mitigation: 0.3's metric gate; one composite per object keeps ids stable.
7. **Existing `.dx.svg` files:** files exported before Phase 0 are not imported as editable drawings (user, 2026-10-30); they still display as images.
8. **Timeline migration (A.5):** canvas tracks target node paths; a missed path rewrite silently drops an animated
   property. Mitigation: A.5's test compares every track and keyframe after the rewrite.
9. **Scope:** Phase E (especially compute) is large; the plan keeps every phase green so the PR is shippable at the
   end of each phase.

## Relative size

| Phase                     | Tasks | Relative size                                                                 |
| ------------------------- | ----- | ----------------------------------------------------------------------------- |
| 0 — one DSL target        | 5     | L (engines' output stage, renderer, illustrator ops; corpus must stay stable) |
| A — data model            | 5     | M (mostly copy; A.4 renames 3D; A.5 migrates timelines)                       |
| B — editor core, 3D first | 7     | L (incl. the shared Timeline panel)                                           |
| C — 2D viewport           | 3     | L                                                                             |
| D — modes                 | 3     | M                                                                             |
| E — retire + consumers    | 6     | XL (compute board is the largest single task)                                 |
| F — review aids           | 3     | M                                                                             |
