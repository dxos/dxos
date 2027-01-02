# @dxos/react-ui-canvas-editor

## 0.18.0

### Minor Changes

- 6bea0e3: The canvas display toolbar can show a Cursors toggle that hides collaborators' pointers, offered when the host sets `EditorDisplay.cursors`. In Composer's Canvas plugin it is on by default, remembered per drawing on each device, and its default is the new `showCursors` setting.
- df3244a: The standalone 2D editor `CanvasEditor` is renamed `Editor2D` (with `Editor2DRootProps`), and `Editor3D` is new: `SceneEditor` with the 3D config, holding its display and camera as `Editor2D` does. The 3D interaction layer `Scene3DEditor` is renamed `Interaction3D` (with `Interaction3DProps`) and moves to `@dxos/react-ui-canvas/3d`, beside `Scene3DView`, with its helpers (`Tool3D`, `faceName`, `partsSummary`, `selectedFace`, `sheetsGroup`, `sheetsUngroup`, `freeIds` and the rest). The 2D camera bar's maths are `camera2D`, beside `camera3D`, and both dimensions fill one view state (`ViewState`, whose atoms are now read-only, with `viewAspects` building the selection and tool aspects from it). `@dxos/react-ui-canvas/3d` adds `useSceneKeys3D`, the 3D layer's keys over the shared bindings, the counterpart of 2D's `useSceneKeys`. Breaking: import `Editor2D` where you imported `CanvasEditor`, and `Interaction3D` from `@dxos/react-ui-canvas/3d` where you imported `Scene3DEditor` from the editor; their parts and props are unchanged. `@dxos/react-ui-canvas/headless` now exports the edge-pan zone, speed and ramp (`EDGE_PAN_ZONE`, `edgeVelocity`), so a test can keep a drag clear of the strip where the canvas pans. A 2D marquee now changes the selection only on its release, as in 3D, so Escape part way through a sweep keeps the selection.
- fbb1685: The 3D editor edits a solid by its parts and draws lines and surfaces.
  
  - **Lines.** The Line tool draws a line across a face, which splits it into faces that Extrude pushes or pulls on their own: pushing a corner through chamfers it, and a face a cut leaves is extruded along its own slant. Line also draws as SketchUp does, click by click: on the ground, on a body's face and off it into space, where the line holds to a world axis the pointer is near and takes that axis's colour. A point snaps to the grid, to the ends of lines already drawn and onto them, and to a body's corners and edges. Each segment is an edge of its own, and a loop of edges that closes, in whatever plane, is filled with a surface: a line across a surface cuts it in two, a rectangle drawn against another shares its side, and lines from a point above a block to its corners make a pyramid on it, each side closed by the block's own edge. An edge is a thin line and a surface a flat sheet with no thickness. Each is selected, swept and deleted by itself: deleting an edge takes the surfaces on it, and deleting a surface leaves its edges. Move carries a surface by its edges.
  - **Making a solid.** Group (⌘G) over drawn surfaces that close, or that leave one flat rim open, makes them one solid, as a group of faces that encloses a volume is in SketchUp: the rim is capped, and the solid moves, extrudes, joins and is cut as a cube does. Ungroup (⇧⌘G) puts the surfaces back. Any other selection is grouped as before.
  - **Point inference.** A drag held to one direction (a gizmo arrow, a pull, or a move with X, Y or Z held) takes its length from another body's corner, a pyramid's apex included, or a drawn edge's end, while the pointer is near it, as SketchUp infers: a face pulled while the pointer rests on a taller block's top corner lands level with it. A dashed guide shows the point it was taken from.
  - **Selection.** With Select, a drag over empty space sweeps a marquee that selects the elements under it, as in 2D; Shift toggles them and Alt takes them away, in 2D too, where Shift used to add. A double-click opens a plain element to its parts: a click then picks the point, edge or face under it, and a marquee picks those wholly inside the box that face the camera. Only what is selected is highlighted, and the part under the pointer shows before a click picks it.
  - **Reshaping.** With Move, the gizmo stands on the selected parts and moves their corners: an edge moved across its length tilts the two faces on it, and a face with one corner moved out of its plane folds in two. With one face selected the gizmo is turned square to it. A drag stops at the last shape that can be built.
  - **Removing.** With faces selected of an opened element, Delete erases them and leaves the element drawn open there, with no thickness to its walls; it is still a closed solid to Extrude, Move, Join, Subtract and export. Delete on an edge erases the two faces it lies between, and on a point the faces round it. Deleting a solid that was extruded, moved or erased deletes the steps it was built from too, where it used to draw the step before in its place.
  - **Fixes.** Every face of a solid that was moved and then extruded can be picked. An element that an undo or a peer removes is no longer selected, and a solid that was moved keeps its place when another solid is built from it. Copying a surface copies its edges, so the pasted surface is drawn.
  - **Debug.** A Debug toggle in the 3D display panel draws the hidden geometry: every triangle's edges.
  - **Zoom.** A pinch and the wheel zoom about the pointer in 3D: what is under it stays there.
  
  API: two 3D element kinds store drawn lines, `edge` (`along`, its two ends about its centre) and `face` (`edges`, the ids of the edges round it); `faceEdges` reads a face's edges, a `delete` takes the faces that name a deleted edge, and a `move` of a face moves its edges. `@dxos/react-ui-canvas/3d` gains `drawLine` and `loopsThrough` (what a new line cuts, and the loops it closes) and `sketchOf`, `edgeElement`, `faceElement`, `placedEdge`, `facePlace` and `sketchData`; `SceneRenderer3D.sketched` tells how an edge or a face is drawn. Solids have two more operations: `move` (`target`, `vertices`, `by`), written by the new `reshape` layout intent, and `erase` (`target`, `face`, `profile`), written by the new `erase` intent; `reshapedId` tells which element a reshape writes, and a solid intent over an `edge`, a `face` or a `score` is refused. The `shell` layout intent (`id`, `faces`) writes a third, `shell` (`operands`, the faces), and `closesShell` tells whether faces bound one; the editor's `Dimension.solids` gives Group and Ungroup a layout edit to try first, which 3D's `sheetsGroup` and `sheetsUngroup` supply. `MeshData.drawn` holds the triangles drawn of a solid with a face erased. The viewport contract's `face` and `onFaceChange` (`FaceSelection`) are now `parts` and `onPartsChange` (`PartSelection`), and gains `debug`; `SceneRenderer3D.selectFace` is `selectParts`, and `attachHandle` stands a move gizmo free of any item. A `GeometrySource` may say why a solid cannot be built (`problem`).
- c346f6a: The canvas tool rail splits its create tools into Shapes, Links, Draw and Content groups, each folding into a flyout of its own when the rail runs out of room; the Shapes flyout is a grid of icons, a kind that names one of these groups joins it, and the drawn spline is now called Smooth line. A 2D drawing can be copied to the clipboard as a PNG (Copy as image, on the actions bar), the selection or the whole view when nothing is selected, cropped to the drawing and ready to paste into a chat. A shape dragged in from the rail no longer shows a pink fill while it is placed. `viewWorld` (`@dxos/react-ui-canvas`) draws a view as the diagram renderer's world objects, shared by the SVG export and the copy: outlined shapes (clouds, polygons, polylines, hulls) as their outlines and group instances as their parts. `toSvgFile` (`@dxos/diagram`) takes `crop` to frame the drawing alone rather than from the origin. On the lattice, a batch no longer places a shape on the cell a locked shape in it is given, dynamic placement no longer pins shapes the change did not move, and a move with no mode to place it keeps to the grid.
- a218123: `@dxos/react-ui-menu` exports `RadialMenu`, a pie menu modelled on Kando: items sit in a ring around the pointer, submenus open in place, and a click or a held stroke released over a slice selects an item by direction; a click past the ring cancels it, and the arrow keys step round the ring. With `submenuLayout: 'arc'`, submenus open on hover as arcs beyond their slice, any number deep; `size` is `sm` (default), `md` or `lg`; an item's optional `angle` fixes its direction in the ring, so the rest stay put when items come and go; the backdrop is opaque and outlined by default (`surface: 'translucent'` shows the surface through). `CanvasEditor.Root` takes `contextMenu: 'radial'`, and with `CanvasEditor.RadialMenu` composed inside it the 2D canvas opens the radial menu on right-click instead of the list menu, with submenus as arcs and a pressed link end's markers as a Start/End submenu (a dimension's `menuLead`). plugin-canvas uses the radial menu by default; its Context menu setting switches back to the list.

### Patch Changes

- d6d1c54: When an agent edits a drawing, the view fits the drawing as edited. It used to frame the drawing as it was before the edit, so a shape the agent added could land outside the view.
- 3b9147d: Two fixes to the 3D Extrude drag. The face now stays under the pointer: its distance is where the pointer's ray meets the face's normal, where it was the drag's length scaled at the press, which ran ahead of the pointer as the face came towards a perspective camera. And a selected solid no longer flickers while a drag reshapes it, as an extrusion's preview does after an undo: the renderer puts its new triangles into the mesh it has, where it made a new mesh each move and lost the outline for a frame.
- ad06e1e: Add slide templates to presentations: a page of nested grid cells that a slide fills, picked in the layout picker and edited with guides and rulers. A markdown document's tables are now edited in place by a table editor, and a tooltip no longer opens over the menu its trigger has opened. A new markdown table is three columns by three rows of empty cells, with the caret in its first cell. The table's toolbar shows only while the focus is in the table, Backspace or Delete beside a table goes into it without deleting it, and a table that holds a suggested change is shown as its markdown so the change stays in view. On a locked canvas the radial menu shows only Copy, where it used to show every command disabled and submenus that did not open. A slide whose frontmatter says `autosize: true` shrinks its body until each region fits its cell.
- Updated dependencies [05d19a3]
- Updated dependencies [5d75f5a]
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
- Updated dependencies [8af364f]
- Updated dependencies [a218123]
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
  - @dxos/react-ui-menu@0.18.0
  - @dxos/react-ui-canvas@0.18.0
  - @dxos/diagram@0.18.0
  - @dxos/scene@0.18.0
  - @dxos/react-ui@0.18.0
  - @dxos/react-ui-form@0.18.0
  - @dxos/react-ui-list@0.18.0
  - @dxos/animation@0.18.0
  - @dxos/react-ui-animation@0.18.0
  - @dxos/effect@0.18.0
  - @dxos/react-hooks@0.18.0
  - @dxos/ui-theme@0.18.0
  - @dxos/ui-types@0.18.0

## 0.17.0

### Minor Changes

- 58b36b7: A canvas can open framed on a box of the drawing rather than on its own contents. `CanvasSettings` takes `fitFrame`
  and `fitZoom`, which `CanvasEditor.Root` threads through to the 2D host, so drawings that each fill a page differently
  open at ONE scale and read as one deck instead of nine drawings.

  `@dxos/plugin-presenter` exports `createPresenterStoryPlugin` from a `./testing` subpath, which stands in for
  plugin-deck's ephemeral state when a presentation is shown outside the deck.

- 10a11da: A canvas selection can be restacked — `Bring to front` / `Send to back` in the right-click menu and on ⌘] / ⌘[ — and a layer now paints its nodes and links in one order by `z`, so a shape drawn over a link covers it and a link drawn over a shape crosses it, matching what the Views list shows and what a click selects. The selection is no longer raised above its neighbours.

  A 2D layout carries a `grid` pitch, which the new `Drawing` inspector section edits along with the lattice, and `DEFAULT_GRID` is 12 (major cell 48). Every default and fixture geometry that was written in 64px cells — shape sizes, layout pitches, the compute shapes and circuits, the `.dx` exemplars — is now expressed in major cells, so it holds whatever the drawing's grid is. ⌘' toggles the background grid, and shape text is 20px.

- b0113a1: Composite objects whose parts follow their frame, declared in the scene DSL.

  A part of a composite can now say, per axis, which of its edges follow the frame
  (`constrain` over `min | max | stretch | center | scale`), so an Object drawn at
  another size lays itself out instead of scaling like a picture — a card's footer
  stays on its floor and its body grows. A tool declares its shape as DSL source
  (`composite <id> { element … }`) rather than painting it in a React view, and
  every shape that tool draws is an Instance of one definition, so restyling any
  of them reaches them all while each one's text stays its own.

  A part may be `optional`: it is switched off for one Instance from the Properties
  panel, the part naming it in `grow` takes its room, and a part that `follows`
  another goes with it — so a card without a footer is the same Object as a card
  with one, not a second definition. A part `bind`s to any field of the Instance,
  not only text, so a card's glyph is its own typed `icon`. A `polyline` part
  authors its vertices in the DSL (`points="0,0.5 1,0.5"`), as fractions of its own
  frame, so a template can draw a rule that stretches with the shape it is in.

  Double-clicking an Object now edits it where it stands: its parts become what the
  editor acts on and the drawing around them fades, as 3D already did. Links gain
  an `ortho` variant and the Properties panel a Variant selector (straight,
  orthogonal, elbow, curve, spline).

  The built-in Card and the UML class are composites themselves: each declares its
  template and places an Instance of it, so its regions are parts in the Views tree,
  edited in place, with the data still typed on the shape.
  `@dxos/react-ui-canvas-editor` gains a `./testing` entry point so a plugin's own
  kind can be rendered through the shared editor in a story.

  Cards, text shapes and gestures also sit on the canvas's own grid:

  - `card` and `icon` are built-in node types. A card is a glyph and a title, a body, and a footer over
    a hairline, each edited in place; an icon is any Phosphor glyph at any of its six weights. The
    `card` and `icon` prototypes remain for a contributed kind that paints a view of its own.
  - A gesture lands on the finest grid level drawn rather than the major one, so a shape can be placed a
    cell from its neighbour and lands on the lines under the pointer. `SceneSnap.snapMinor` is gone:
    `snap` is that function now.
  - A move draws the box it will land in, not only when the drop would be refused.
  - The text node (`note`) draws no fill, border or radius of its own, and `padding` is a property of
    the two types that draw text in a box — the rectangle and the text node — defaulting to the minor
    grid cell it was hardcoded to.
  - Default and minimum sizes are whole numbers of grid cells: a rectangle is 4 x 2 nominal units and a
    card 4 x 3, and an ellipse resizes down to a quarter unit.

  Hulls: a border round a set of shapes, which a link's route respects.

  - The Hull tool drags a frame that takes the shapes inside it, and Enclose draws a hull round the selection. A hull's
    Hull property is `perimeter` (round the shapes) or `box` (the rectangle that bounds them); its frame follows
    whatever is inside it, moving it moves them, and it is styled as any shape is.
  - A hull is stored as a group: an Instance with `hull` set over an anonymous composite of its shapes, as the Group
    command makes one. The 2D editor draws that group opened out, so a shape inside a hull is selected, moved and
    linked directly.
  - On a lattice the border runs along the gutters, and an elbow link keeps to the side of it both its ends are on: a
    link between two shapes inside stays inside, one from outside crosses the border once, and one between two shapes
    outside goes round the hull.
  - The lattice no longer snaps a composite's parts, which are placed about the composite's own centre.
  - In the Views inspector a hull's shapes are rows under it, and a row dragged onto a hull, or beside a row of
    another hull or of none, moves its shape into, between or out of hulls.

  The display panel's grid switch on a lattice scene can be turned off: pressing the option that is drawn (its cells,
  or the grid) draws neither, as pressing dots or lines already did elsewhere. A lattice scene draws no grid when the
  look has none.

  A link's free end is drawn where it will land while it is dragged: on the port or node under the pointer, else on
  the grid. An orthogonal link with a free end keeps its corner on one side of the line while that end is dragged,
  rather than jumping across it at the diagonal.

  An elbow link to an end on no port turns twice, halfway between its ends, on a lattice scene too, where it used to
  follow the nearest gutter line. The Properties panel's Type field now changes how a link is drawn: it was refused by
  the form and ignored by the edit behind it. A form field's error icon shows the error in a tooltip.

  The Drawing section's Cell and Gutter are whole counts of grid cells: the lattice stored is the counts times the grid
  size, so a new grid size rescales it. Turning the lattice off and on again brings back the lattice the drawing had.
  A lattice that changes size keeps every shape on the cells it had, the shapes inside a hull included: the lattice mode
  re-seats a layout's shapes when a `layout` intent writes a new lattice.

  A hull has an `inset`: a whole number of grid cells its border is drawn inside its line. On a lattice the line is the
  centre of the gutter, which the inset leaves clear, and a link inside the hull runs between the border and the shapes;
  off a lattice the inset comes off the margin. A link outside an inset hull runs along the gutter's centre line, as it
  would with no hull there. `fitHulls`, `hullOutline` and `enclose` take the grid pitch, and `gridPitch` is the one rule
  for the pitch a drawing is on. The Properties panel shows a hull's border and inset side by side.

  The default lattice's gutter is 8 by 8 grid cells (128 by 128 px, where it was 128 by 64). A drawing put on the
  default lattice from now on takes the new one; a drawing already on a lattice keeps its own. plugin-canvas's
  reference diagrams are drawn on it: their `.dx` sources name `grid=384x256`, and their compiled commands and SVG
  renders are regenerated.

  plugin-canvas contributes its own extension tools through `CanvasCapabilities.NodeType`, the space graph first: one
  ECHO space as a circle of objects on a hexagonal lattice, with its seed, spacing and hue as Properties. The tools
  panel has two more groups after the shapes: `Containers` (the hull and the view) and `Extensions` (the card, and
  every kind a plugin contributes unless it names a group of its own, so plugin-uml's class is there too);
  react-ui-canvas exports `CONTAINERS_GROUP` and `EXTENSIONS_GROUP`.

  An extension kind keeps its own fields under its element's `data`, not at the element's top
  (`Schema.Struct({ ...Scene.Element2D.fields, type, data: Schema.Struct({ … }) })`), so a kind's field never meets the
  base's or another kind's; `Scene.BaseElement` gains the `data` slot. The engine's node carries the same `data`: a
  view reads it with `kindData(schema, node)`, a part or a bind names a field as `data.<field>`, and the Properties
  panel shows it last, as a group labelled `Custom`. `kindNodeDef` refuses a kind that declares a field of its own at the
  top, unless it extends a core prototype whose frame reads fields there (a card's `icon`, `body`, `footer`).
  `KindRegistry` gains `dataFields(type)` and `normalize(element)`. **Migration:** move a kind's own fields into
  `data` in its schema, its `create`, its view, and its `parts` / `fields` / template `bind` names. A stored element
  with the fields at its top is read as before and written back under `data` on its next edit. plugin-uml's class
  keeps `attributes` and `methods` in `data`.

  Conductor's compute shapes follow the same rule in a board's stored shape, its scene element and the engine's node:
  the compute `node` id and each shape's own fields (a constant's `value`, a template's `valueType`, a random number's
  `min` and `max`, a trigger's `functionTrigger`) are under `data`. **Migration:** pass a shape's own fields to its
  factory under `data` (`createConstant({ data: { value } })`) and read them from `shape.data`; a board stored with
  the fields beside the shape's own opens as before and is rewritten on its next edit.

  The space graph's Properties are two to a row; Population is Node density, and Base dots (off unless turned on) draws
  the lattice points that hold no object.

  A link's elbows are sized by the drawing's grid: a corner is cut one grid cell back, a smart link's stub leaves its
  port by half a major cell, and lanes sharing a gutter are a cell apart, where each was a fixed length of the default
  grid. `linkGeometry`, `viewLinkGeometry`, `linkPath`, `smartPoints` and `splinePath` take the grid as a last
  argument (the default grid when left out), and `ControlFrame` a `grid` prop.

  A port is the same size on screen at any zoom, as a resize handle is; it grew with the drawing, and covered a
  zoomed-in shape. A selected shape drawn too small for its resize handles (under 40 px on its shorter side) shows
  its outline alone, where the handles overlapped and hid it; `handlesFit(bounds, zoom)` is the rule. The Properties
  panel shows a part selected inside an Object that is being edited in place, where it
  showed nothing selected.

  The card is authored at the size the tool draws it (16 by 12 grid cells, `CARD_SIZE`): a two-cell glyph, the title
  half a cell beside it, the body half a cell under the header, and a two-cell footer half a cell under the body and
  half a cell off the floor. Its text has sizes of its own (title 18, body 16, footer 14) and its glyph is 24 px. The
  scene DSL reads and prints a 2D element's text size (`fontSize=18`), and an icon node with a `fontSize` in its style
  draws its glyph at that size, where it took 70% of its frame. plugin-canvas's space graph component is `Graph`
  (`graphSpec`, `GraphNode`, `GraphData`), its tool named Graph; the element type is still `space-graph`.

  A Draw tool (S), after Polyline in the tools panel, draws a line in one stroke: it samples the pointer while
  the button is down and lands the stroke as a polyline run as a curve through a few of the samples
  (`PolylineParams.smooth`, also a switch in Properties; `simplifyPath`; `NodeDef.freehand`). The tool stays in hand for
  the next stroke, and a stroke begun on a shape is drawn over it. The card's title is centred beside its glyph; the
  scene DSL also reads `alignHorizontal` and `alignVertical`.

  A form field with no value shows the default its schema declares (Effect's `default` annotation,
  `Schema.Number.annotate({ default: 26 })`) as its value. Showing it writes nothing: the form holds no value for the
  field until it is edited. The space graph declares its defaults this way, so the Properties panel and the drawing
  agree on an unset field.

  The Properties panel shows a shape selected inside a hull, where it showed nothing selected.

  A switch or checkbox keeps its visually hidden input inside itself (`position: relative` on `.dx-switch` and
  `.dx-checkbox`): in a scrolling form the input was left behind, and focusing it scrolled a clipped ancestor, which took
  the Properties panel out of view when a toggle far down it was pressed. The Properties panel shows Fill and Border as
  a shape draws them, so a type that draws all it shows (text, an icon) reads off until one is asked for. A node type
  may be an `outline` (`NodeDefSpec.outline`): its border is the frame's and is on, with no fill unless asked for one.
  Being part of the drawing, an outline keeps its colour while the node is selected or hovered; the selection frame
  alone marks it. The space graph is one, so its ring is its Border, and turning it off or on moves nothing inside it.
  A vector field's stack no longer asks a plain fieldset for a gutter, which logged a warning.

  `@dxos/ui-types/phosphor` exports `phosphorIcons`, the name of every regular Phosphor glyph. It is an entry of its
  own rather than part of the package's index, and `iconOptions()` imports it when a picker first asks, so the
  catalogue is not downloaded with the app.

  A double-click off an Object being edited leaves it. The Card tool's icon is `ph--article`.

  A `diagram` fence in a markdown document draws as a diagram, in the editor's light or dark palette:
  `SvgFile.toSvgFile` takes `{ theme, transparent }`, `diagramPreview()` follows the editor's colour mode, and
  plugin-canvas contributes it to the markdown editor.

- fba77f7: `@dxos/app-toolkit/ResetDialog` is the fatal error dialog an app shows in place of itself: the error, its stack, a copy of both and Reload, with optional handlers that each add a button (reset, safe mode, recovery, log download, a crash report). `SceneEditor.Root` takes an `overlay` that its viewport draws in every role, so a section or card shows what an article does, such as collaborators' cursors.

### Patch Changes

- 3d22d48: You can follow a peer around a space. Follow sits next to Jump and Go to on a peer's row and follows whichever of their sessions moved last; with the sessions toggle on, each session row has a Follow that stays on that session. While you follow, your deck shows theirs: the same planks in their order, scrolled to the plank at the front of theirs, with each plank keeping their top line at the top and the companions they have open. With no planks reported, it opens the object they attend, at the path they opened it from. None of it moves your caret or focus, and they send their location every 100 ms instead of every second. A plank your deck has no URL binding for (a type from a plugin you lack) is left out, and your deck scrolls to the nearest plank of theirs it holds instead. Scrolling, clicking or typing in a plank, attending an object outside what you show of them, going back or forward in history, or pressing Escape stops it, and so does the leader being gone from the space for five seconds. A follow pauses while you cannot open what they attend and picks up again once you can. The Members tab shows a dot while you follow, and the leader's row sits first in its list with Stop. A `Locator` reveal takes `follow` to scroll without moving the caret and answers whether it revealed the anchor, so a follower whose editor mounts late still lands on the leader's line, a deck companion's `badge` atom can hold `true` to draw a dot, and `LayoutOperation.Set` takes `focus: false` to focus no plank and a `workspace` to set the planks in, as `Open` does. View state can now be followed: a `ViewState` aspect declared with `follow: 'write'` has its values for the space and each open object sent with presence, and a follower writes the leader's into its own view state; one declared `follow: 'reveal'` is sent for the follow to apply. The deck reports its front plank as the space's `ViewLocation` and its open companions as `AppCapabilities.Companions`, and the follow applies them with `LayoutOperation.ScrollIntoView` and `UpdateCompanion`. A project's view state is followed, so a follower sees the leader's tab, spec and chart; so is a presentation's slide, and a drawing's camera in tldraw, excalidraw and the 2D canvas, which a drawing variant takes as `camera` and reports with `onCameraChange`. The 2D canvas editor applies a host camera that changes while it is open. A project's view state is now keyed by its EID, so the tab each project last showed resets once. `GraphPath.getEidFromPath` names the object a graph path points at. A schema form's boolean field carries its JSON path as `data-testid`, as text fields do. Leading shows too, in amber on every screen: the Members tab's dot appears on both sides, a follower's leader row rises to the top of Members and carries Stop, and a leader sees its followers under "Following you". Every plank heading, companions included, washes in amber over a one-pixel underline while you follow or are followed, through a new `AppCapabilities.LayoutAccent` the deck applies, and those people's avatars ring in amber. A deck companion takes a `badgeHue` for its rail dot.
- Updated dependencies [9314c91]
- Updated dependencies [90a7f6e]
- Updated dependencies [c1f845f]
- Updated dependencies [cb058b9]
- Updated dependencies [5ee83e7]
- Updated dependencies [a761a74]
- Updated dependencies [c1c6cf4]
- Updated dependencies [82f2242]
- Updated dependencies [a5742a9]
- Updated dependencies [cab57d0]
- Updated dependencies [58b36b7]
- Updated dependencies [a349ae0]
- Updated dependencies [df16fba]
- Updated dependencies [40271d5]
- Updated dependencies [e82b80a]
- Updated dependencies [9b2b0fe]
- Updated dependencies [10a11da]
- Updated dependencies [08c2910]
- Updated dependencies [6eb0aae]
- Updated dependencies [e8029c3]
- Updated dependencies [81d2cd2]
- Updated dependencies [2fb32b9]
- Updated dependencies [d8b13ad]
- Updated dependencies [1924a44]
- Updated dependencies [b97d8ea]
- Updated dependencies [b0113a1]
- Updated dependencies [e343467]
- Updated dependencies [9a3313a]
- Updated dependencies [034e231]
- Updated dependencies [0590c11]
- Updated dependencies [9fe0e5c]
- Updated dependencies [1302e04]
- Updated dependencies [7067fec]
- Updated dependencies [bc50a90]
- Updated dependencies [08f8784]
- Updated dependencies [39eb10b]
- Updated dependencies [94df7d2]
- Updated dependencies [aec19dd]
- Updated dependencies [a70fb5a]
- Updated dependencies [f7e965a]
- Updated dependencies [2f78880]
- Updated dependencies [9bcc167]
- Updated dependencies [b3a41d3]
- Updated dependencies [908c301]
- Updated dependencies [416201f]
- Updated dependencies [df1380a]
- Updated dependencies [13bc40d]
- Updated dependencies [a1c19cc]
- Updated dependencies [7751052]
- Updated dependencies [545ee73]
- Updated dependencies [2176f79]
- Updated dependencies [22f07db]
- Updated dependencies [9d66bcd]
- Updated dependencies [b15e5c3]
- Updated dependencies [6030742]
- Updated dependencies [074e3e6]
- Updated dependencies [05e0b67]
- Updated dependencies [17a9e75]
- Updated dependencies [b46d89b]
- Updated dependencies [853663c]
- Updated dependencies [1f73ed2]
- Updated dependencies [691fe84]
- Updated dependencies [0166448]
- Updated dependencies [392bed0]
- Updated dependencies [f86f10e]
- Updated dependencies [80818bc]
- Updated dependencies [8554a26]
- Updated dependencies [b8cc7e7]
- Updated dependencies [e99e717]
- Updated dependencies [bc5cea7]
- Updated dependencies [aa1cde1]
- Updated dependencies [4fe25ee]
- Updated dependencies [0ad95b7]
- Updated dependencies [9c5af4a]
- Updated dependencies [2cebedc]
- Updated dependencies [7da5d17]
- Updated dependencies [f299590]
- Updated dependencies [ca2a4a8]
- Updated dependencies [bf1dc0c]
- Updated dependencies [b8e76f9]
- Updated dependencies [3d22d48]
- Updated dependencies [7e07e49]
- Updated dependencies [b159f41]
- Updated dependencies [9f2cacf]
- Updated dependencies [8a66e4e]
- Updated dependencies [d00cc85]
- Updated dependencies [10b3963]
- Updated dependencies [e7ca5d7]
- Updated dependencies [e1d537b]
- Updated dependencies [1a0fff1]
- Updated dependencies [901c1e4]
- Updated dependencies [c1c6cf4]
- Updated dependencies [6f27147]
- Updated dependencies [e67aa80]
- Updated dependencies [df65316]
  - @dxos/echo@0.17.0
  - @dxos/react-ui@0.17.0
  - @dxos/ui-types@0.17.0
  - @dxos/react-ui-canvas@0.17.0
  - @dxos/diagram@0.17.0
  - @dxos/scene@0.17.0
  - @dxos/react-ui-form@0.17.0
  - @dxos/react-ui-list@0.17.0
  - @dxos/react-ui-menu@0.17.0
  - @dxos/animation@0.17.0
  - @dxos/react-ui-animation@0.17.0
  - @dxos/ui-theme@0.17.0
  - @dxos/react-hooks@0.17.0
