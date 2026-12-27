# 7. Layout of plugin containers: what a declarative vocabulary must cover

Scope: `packages/plugins/*/src/containers/**/*.tsx`, without stories, tests and `testing/`. Paths below omit `packages/plugins/`.
Unit = one directory under `src/containers/` (or a loose file there); its files are summed.
Nothing in the repo was changed. The scripts it names (`7-*`) were temporary and are not in the repo.

## 1. Census

```
node 7-census.cjs     # AST count of JSX tags and calls (TypeScript 6.0.3 parser)
node 7-classify.cjs   # same, following JSX into the plugin's own src/components; shape table
node 7-split.cjs      # statement-level line split over every container (heuristic)
node 7-props.cjs      # JSX attribute and child kinds
node 7-blockers.cjs   # units touching each feature the grammar lacks
node 7-returns.cjs <plugin>/<Unit> ...   # JSX skeleton of a unit
```

**420 files, 341 units, 89 plugins, 59,799 lines.** Unit LOC: p10 35, p25 58, median 110, p75 194, p90 364, max 2,725 (`deck/Deck`).

| Unit LOC | Units | Lines |
| --- | --- | --- |
| 1-50 | 70 | 2,430 |
| 51-100 | 75 | 5,443 |
| 101-200 | 113 | 15,786 |
| 201-300 | 33 | 8,206 |
| 301-500 | 33 | 12,468 |
| 501-1000 | 13 | 9,293 |
| over 1000 | 4 | 6,173 |

17 units (5%) hold 26% of the lines. JSX lines per unit: median 25, p90 80. JSX elements cover 13,258 lines, 22% of the total.

**Naming change since the earlier docs:** `Panel.Toolbar`, `Panel.Content` and `Panel.Statusbar` have zero uses. The slots are now `Panel.Header`, `Panel.Body` and `Panel.Footer`. Toolbars are `ActionToolbar` fed by `useMenuBuilder`/`MenuBuilder`, or a hand-built `Toolbar.Root`.

Units using each part. "Own" is JSX in the container; "incl. components" also follows tags into the same plugin's `src/components` (151 units, 44%, delegate that way).

| Part | Own | Incl. components |
| --- | --- | --- |
| Panel.Root | 137 (40%) | 159 |
| Panel.Header (toolbar slot) | 107 | 129 |
| Panel.Body | 136 | 158 |
| Panel.Footer (status slot) | 14 | 17 |
| ActionToolbar | 45 | 60 |
| Toolbar.* | 53 | 73 |
| either toolbar | 96 | 126 |
| ScrollArea | 37 | 70 |
| Form.* | 65 (Form.Root 55) | 80 |
| Listbox | 10 | 28 |
| Mosaic | 5 | 21 |
| Masonry | 10 | 16 |
| SearchList | 8 | 10 |
| OrderedList | 4 | 6 |
| Feed / MessageThread | 4 (`MessageThread`; no container uses `Feed` directly) | 5 |
| DynamicTable | 2 | 5 |
| Surface.Surface | 42 | 55 |
| Splitter | 6 | 10 |
| Tabs | 9 | 14 |
| Dialog / AlertDialog | 25 | 27 |
| Card | 41 | 77 |
| Status.Empty | 25 | 37 |
| raw `<div>` | 74 (22%), 119 elements | 127 |
| any lowercase HTML tag | 115 (34%) | not counted |
| `Show` (react-ui/flow) | 3, all in plugin-tasks | not counted |

`Menu.Root` appears in 4 units, `useMenuActions` in 6, `useMenuBuilder` in 45.

| Hook | Units | Calls |
| --- | --- | --- |
| useCallback | 212 | 769 |
| useMemo | 177 | 515 |
| useState | 154 | 391 |
| useEffect | 93 | 178 |
| useRef | 65 | 149 |
| useTranslation | 199 | 284 |
| useOperationInvoker | 153 | 175 |
| useObject | 115 | 177 |
| useQuery | 74 | 127 |
| useCapabilities / useCapability | 53 / 32 | 76 / 44 |
| useAtomValue | 53 | 83 |
| useResolveRef | 29 | 41 |
| `Obj.update` inline | 45 | 90 |
| `invokePromise(...)` | 145 | 367 |

Heuristic line split over all 59,799 lines: layout 25%, uncategorised logic 23%, comments/blank/braces 21%, imports 10%, state 5%, module-level constants 4%, types 3%, toolbar 3%, data 2%, effects 2%, i18n/invoker plumbing 1%. The rule is first-match on statement text, so "logic" also contains derived values and handlers that a reader would call data or toolbar. Section 3 is the hand-counted version.

## 2. Shapes

**Method.** A script printed each unit's shared-library tags, following the plugin's own components. I assigned one shape per unit by hand from that signature and the name, and printed the JSX skeleton for about 55 unclear ones. I then checked a seeded random sample of 30 by skeleton: 3 were wrong and were corrected. The other assignments were not all opened, so expect up to about 10% error, mostly between `widget`, `detail`, `tabs` and `form`. The full assignment was not kept.

| Shape | Units | LOC (sum / median) | Examples |
| --- | --- | --- | --- |
| widget: optional toolbar + one embedded editor, canvas, map or player | 61 | 7,965 / 93 | `plugin-sheet/src/containers/SheetArticle`, `plugin-explorer/src/containers/ExplorerArticle`, `plugin-script/src/containers/ScriptArticle` |
| list: optional toolbar + scrolling list, stack, tree or table | 45 | 9,263 / 131 | `plugin-inbox/src/containers/SubscriptionsArticle`, `plugin-tasks/src/containers/TaskSetArticle`, `plugin-lighthouse/src/containers/ResearchListArticle` |
| form: properties panel or form article | 34 | 5,779 / 116 | `plugin-magazine/src/containers/FeedProperties`, `plugin-kanban/src/containers/KanbanProperties`, `plugin-trip/src/containers/SegmentArticle` |
| settings: `Form variant='settings'` page | 34 | 4,817 / 103 | `plugin-recorder/src/containers/RecorderSettings`, `plugin-deck/src/containers/DeckSettings`, `plugin-client/src/containers/DevicesContainer` |
| card: object preview or prompt | 32 | 2,063 / 48 | `plugin-file/src/containers/FileCard`, `plugin-inbox/src/containers/MessageCard`, `plugin-assistant/src/containers/QuestionCard` |
| chrome: shell, status bar, indicators, sign-in | 28 | 6,930 / 110 | `plugin-deck/src/containers/Deck`, `plugin-support/src/containers/HelpMenu`, `plugin-space/src/containers/SyncStatus` |
| dialog / popover | 25 | 3,276 / 129 | `plugin-connector/src/containers/SyncTargetsDialog`, `plugin-space/src/containers/CreateSpaceDialog`, `plugin-tasks/src/containers/QuickEntryDialog` |
| master-detail: two live regions | 18 | 4,765 / 243 | `plugin-studio/src/containers/StoryboardArticle`, `plugin-inbox/src/containers/CalendarArticle`, `plugin-sandbox/src/containers/RepositoryArticle` |
| tabs: one body switched by a tab or toggle group | 16 | 7,244 / 398 | `plugin-meeting/src/containers/MeetingArticle`, `plugin-projects/src/containers/ProjectArticle`, `plugin-routine/src/containers/RoutineArticle` |
| dashboard: scrolling sections or surfaces | 12 | 1,828 / 110 | `plugin-space/src/containers/SpaceHomeArticle`, `plugin-finance/src/containers/PortfolioArticle`, `plugin-agent/src/containers/AgentState` |
| detail: read-mostly page for one object | 12 | 2,176 / 136 | `plugin-connector/src/containers/ConnectionArticle`, `plugin-bookmarks/src/containers/BookmarkArticle`, `plugin-space/src/containers/RecordArticle` |
| gallery: masonry | 10 | 2,134 / 238 | `plugin-magazine/src/containers/MagazineArticle`, `plugin-studio/src/containers/GalleryArticle`, `plugin-commerce/src/containers/SearchArticle` |
| chat | 5 | 761 / 145 | `plugin-thread/src/containers/ChannelArticle`, `plugin-thread/src/containers/ThreadArticle`, `plugin-assistant/src/containers/ChatArticle` |
| delegate: only a Surface | 5 | 242 / 48 | `plugin-blogger/src/containers/PostArticle`, `plugin-library/src/containers/BookNotesCompanion`, `plugin-deck/src/containers/DetailCompanion` |
| board | 4 | 556 / 168 | `plugin-kanban/src/containers/KanbanArticle`, `plugin-pipeline/src/containers/PipelineArticle`, `plugin-board/src/containers/BoardArticle` |

What the counts say:

- The chrome is uniform: `Panel` + header toolbar + body covers most article shapes. The bodies are not. Excluding lowercase HTML and tags my resolver traced to the plugin's own components, containers instantiate 432 distinct tag roots; 331 appear in exactly one unit and only 35 in five or more. (Some of the 432 are helpers local to the container file.) A further 198 plugin/component pairs were traced to `src/components`.
- Only 47 units (14%) are built wholly from a list of 39 common shared kinds, plus 23 more if raw HTML is allowed. Of the 47: settings 14, form 10, dialog 9, card 7, delegate 4, list 2, gallery 1.
- The largest shape (widget, 61) has almost no layout to describe. Its content is an opaque component.

## 3. Twelve containers read in full

None is among the 10 in CONTAINERS.md. Lines were assigned by hand from line ranges (`7-twelve.py`). "Toolbar" includes toolbar JSX and dialog action rows. "Other" is imports, types, comments, blanks, `useTranslation`/`useOperationInvoker` and braces.

| Container | Shape | LOC | Layout | State / selection | Toolbar / actions | Data | Domain | Other |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| inbox/SubscriptionsArticle | list | 217 | 71 | 33 | 19 | 19 | 18 | 57 |
| studio/StoryboardArticle | master-detail | 201 | 42 | 19 | 25 | 22 | 38 | 55 |
| magazine/MagazineArticle + useToolbar | gallery | 341 | 35 | 37 | 80 | 4 | 94 | 91 |
| kanban/KanbanArticle | board | 168 | 55 | 0 | 0 | 44 | 22 | 47 |
| thread/ChannelArticle | chat | 145 | 31 | 4 | 13 | 17 | 25 | 55 |
| connector/SyncTargetsDialog | dialog | 168 | 44 | 10 | 17 | 15 | 28 | 54 |
| recorder/RecorderSettings | settings | 129 | 69 | 5 | 0 | 10 | 0 | 45 |
| magazine/FeedProperties | form | 122 | 24 | 1 | 0 | 11 | 48 | 38 |
| meeting/MeetingArticle | tabs | 204 | 37 | 13 | 58 | 35 | 17 | 44 |
| explorer/ExplorerArticle | widget | 166 | 34 | 29 | 24 | 5 | 33 | 41 |
| space/SpaceHomeArticle | dashboard | 110 | 29 | 0 | 37 | 0 | 0 | 44 |
| connector/ConnectionArticle + ConnectionView | detail | 478 | 194 | 4 | 0 | 52 | 42 | 186 |
| **Total** | | **2,449** | **665 (27%)** | **155 (6%)** | **273 (11%)** | **234 (10%)** | **365 (15%)** | **757 (31%)** |

Of the 1,692 lines that are not "other": layout 39%, domain 22%, toolbar 16%, data 14%, state 9%. A layout vocabulary by itself therefore addresses about 40% of the body, and toolbar plus state another 25%.

### What stops each one in the current grammar

Every container that shows text also needs translated labels, and all but SpaceHomeArticle read async or reactive sources; these are not repeated per row. Checked against `packages/ui/ui-template/src/model.ts` and `src/react/renderer.tsx`.

| Container | Specific blockers |
| --- | --- |
| SubscriptionsArticle | Selectable rows need a custom tile (checkbox, title, count), but a `collection` with `select` or `selections` renders only `item-label` text and ignores its children (`renderer.tsx`, `collection`). No checkbox or indeterminate control. Two different empty messages need nested `show` over derived values. |
| StoryboardArticle | No `surface`/custom widget tag for the player and variants. Draggable stack and `onMove` have no event. `resizable` fixes both panes at 50/50 with a 15 minimum; this needs an anchored 18rem start and a minimum of 8. Append awaits a dialog result, and operation handlers are synchronous. Selection is plank view state, not a template slot. |
| MagazineArticle | No masonry arrangement. Toolbar needs icons, a toggle group, a gap separator and labels computed from state; a button takes only `label` and `enabled`. No footer slot or progress kind. |
| KanbanArticle | Board is one opaque component with a projection model and an items atom passed as objects. No kind can host it. Branch on `spec.kind` is expressible with `switch`. |
| ChannelArticle | Message thread and call surface have no kind. Header exists only when an action is available (expressible with `show`). `onSend` returns a boolean that decides whether the input clears; an event returns nothing. |
| SyncTargetsDialog | No dialog kind (title, description, footer, close). Multi-select needs a mounted capability with `select`/`extendTo`. Item description has no slot. Submit is async with pending and error states. |
| RecorderSettings | `form` renders all fields plus actions; this needs `variant='settings'`, filtered fields and custom rows between fields. No select control. Live level meter is a custom widget. |
| FeedProperties | No switch control. The toggle creates a Trigger if none exists: async domain logic. The rest is a label, a switch and a `show`. |
| MeetingArticle | Tabs come from plugin capabilities (`collection` cannot produce `tab` or `match` nodes; both are static). Body is a Surface, or a component supplied by a capability. |
| ExplorerArticle | Compound visualisation widget. Hover dispatches a DOM event carrying the target element. Toggle group with icons. Query editor in the toolbar. |
| SpaceHomeArticle | Closest to pure layout. Needs `surface` (one unlimited, one `limit=1`), a scroll region with a pinned row, a gutter chosen by device mode, and a toolbar built from app-graph actions. |
| ConnectionArticle | Seven conditional rows map well to `show` + `control`. Blocked by form rows with label, description and error slots; commit on blur or Enter; a nested schema form per binding whose schema comes from a capability, not a registry key; and a Surface slot. |

Frequency across all 341 units (`7-blockers.cjs`):

| Feature the grammar lacks | Units |
| --- | --- |
| i18n (`useTranslation` or MenuBuilder label tuples) | 214 (63%) |
| ECHO reads: `useQuery`, `useObject(s)`, `useResolveRef`, `useType` | 159 (47%) |
| calls to an operation invoker from the container | 153 (45%) |
| plugin-owned widget from `src/components` | 151 (44%) |
| effects | 99 (29%) |
| capability reads | 91 (27%) |
| Surface node | 55 (16%) |
| action-graph toolbar | 51 (15%) |
| shared attention selection / view state | 47 (14%) |
| none of the above | 21 (6%) |

## 4. Gaps in ui-template: CONTAINERS.md §2.1 against current code

CONTAINERS.md was last changed 2026-09-26. Commits to the source since then are migrations of the component library, by title.

| Listed gap | Current state |
| --- | --- |
| 1. `ref` / `query` resolution | **Open.** No tag or binding kind. A host may pass query results as module `inputs`. A path can walk through `.target`; an unloaded ref then resolves to `undefined` with no subscription and no error (probe). |
| 2. Command channel | **Partly closed, for one case.** `capability="alias.name"` reaches a mounted instance's senders, but only `collection` uses it and only for `select`/`extendTo`. No scroll, focus or save. |
| 3. Surface node | **Open.** `<surface>` is a parse error (probe). |
| 4. i18n labels | **Open.** `label` is a raw string. |
| 5. Keys, focus, drag | **Open.** Exceptions built into the renderer: Escape deselects in the single-select list, and focus marks a container attended. |
| 6. Layout | **Partly closed.** `columns`/`rows` tracks and two-pane `resizable` exist. Responsive aspects, masonry, parts and virtualization are open. |
| 7. Editor embedding | **Open.** |
| Module contract, `var`, `use`, `let from=`, derived exports, machine instances (marked "proposal" in §2) | **Closed in the framework-free core** (`src/system.ts`). `machine=` is still only a named initial value. |

Gaps CONTAINERS.md does not list:

1. **Row events do not carry the row.** `useSystem.dispatch` forwards `payload` and `scope.frames` but not `scope.item`, and a button dispatches with no payload (`src/react/useSystem.ts`; `control` in `renderer.tsx`). A per-row delete button cannot tell its handler which row was clicked.
2. **Per-item state collides.** A `let` inside a `collection` publishes at the same path for every item (probe: both items resolve to `r.row.open`). DESIGN.md mentions instance-per-item state as open.
3. **Selectable lists cannot have custom rows** (see SubscriptionsArticle).
4. **No async operations.** `dispatch` treats a returned value as the next UI state. In the probe an async handler replaced the whole `ui` tree with a Promise. A module operation that returns one throws instead.
5. **Unknown attributes pass silently.** `icon="ph--x"`, `bogus="1"` and `columns="banana"` all parse; the renderer drops them. The source comments acknowledge that props are unchecked.
6. **No escape to a custom component.** `Renderer` is a closed map over `Tag`, so each of the plugin widgets in 44% of units needs a grammar or renderer change, or a `surface`.
7. **Control set is input and button.** No checkbox, switch, select, toggle group, icon, separator, menu, progress, dialog, card, scroll region or header/body/footer slot.
8. **Not adopted.** No package other than `@dxos/ui-template` itself lists it in `package.json`.

Stale statements in the docs:

- CONTAINERS.md says optimistic overlays landed as `Optimistic.make` in app-framework and were piloted in `TaskSetArticle.useSetTasks`. Neither name exists in current source.
- Several "current shape" rows are out of date. OutlineArticle and OutlineCard now use `useResolveRef` and `Show`, and the `tick`/`bump` fan-out and `subscribeHierarchy` are gone. TaskSetArticle selection is now attention state (`useSelection`), not `useState`.
- README lists two intrinsic bindings (`when`, `on`); the parser has a third, `enabled` on `control`.

## 5. Would a typed TypeScript/JSX or data-object form cover the same shapes?

No choice is made here. The first point applies to every form.

**The blockers are semantic, not syntactic.** Async bindings, i18n, Surface, row payloads, commands, drag and async operations are missing from the model and renderer. Changing the authoring syntax closes none of them, except where TSX is allowed to fall back to plain React.

**XML is already only a codec.** `parse()` returns a plain `Node`, and `render()` takes a `Node`. A data-object form is the existing model; `select()`, `item()`, `fromState()` and `fromItem()` in `model.ts` already build typed bindings for it.

What container JSX uses today (4,040 elements, 7,703 attributes, `7-props.cjs`):

| Attribute value | Count | Share |
| --- | --- | --- |
| static literal | 2,730 | 35% |
| bare name or path | 2,594 | 34% |
| `t(...)` | 427 | 6% |
| other expression | 748 | 10% |
| handler reference | 704 | 9% |
| inline function | 293 | 4% |
| spread | 171 | 2% |
| JSX as a value | 36 | under 1% |

Children: 351 `&&`, 135 ternaries, 106 `.map`, 13 render functions. So about 75% of attributes are static, a path or a label, and most child logic is `show`, `switch` or `collection`. The "path" row counts syntax only: many are local variables computed above the return.

| Evidence | Favours typed TS/JSX | Favours a data object | Favours XML text |
| --- | --- | --- | --- |
| Type checking | README calls string paths "the sharpest argument for a TSX authoring surface over XML". XML accepts `columns="banana"`. | Same checks through `select<State>()`. | Only declared names are checked, at parse time. |
| Open set of widgets | 331 of 432 tag roots occur in one unit; JSX imports them directly. | Needs a registry or a component reference. | Needs a registry or `surface`. |
| Existing practice | Compound JSX everywhere; `Show` already mirrors the grammar but only 3 containers use it. | `MenuBuilder` builds toolbars as a node/edge graph in 45 containers. It carries closures, and has a `custom` render escape. | `FormLayoutAnnotation` stores `<grid><field/></grid>` strings in schemas (`SpaceSchema.ts`, `mandelbrot.ts`, `block-form.ts`, plugin-canvas `Graph.tsx`). |
| Generated or stored layouts (DESIGN.md goals 1-2) | Against: code, not data, unless restricted to build `Node`s. | For, if handlers are operation keys, not closures. | For; the closest fit to the current parser. |
| Auditing what a layout can change | Against: 997 function-valued attributes today. | For, with operation keys. | For: the set of `on-*` keys is static. |
| Framework independence (R-6, R-13) | Against, unless a custom JSX factory emits `Node`. | For. | For. |
| Cost | Tooling already exists. | Verbose nesting; no closing-tag structure. | Two hand-rolled XML parsers already exist (`ui-template/src/parser.ts` and the react-ui-form layout parser). |

Not tested: whether `select<State>()` types behave on real ECHO object and `Ref` types, and whether a JSX factory emitting `Node` keeps useful prop types.

By shape, on the evidence above:

- **Expressible in any form once labels, reads, form rows and Surface exist:** settings, form, delegate, dialog, most detail pages.
- **Chrome only, body stays a component:** widget, chat, board, most master-detail and tabs.
- **Poor candidates:** shell chrome (`deck/Deck`, `mobile/MobileLayout`, `navtree/NavTreeContainer`).

## Bug found while reading

Fixed on this branch; the text describes the code before.

`plugin-connector/src/containers/SyncTargetsDialog/SyncTargetsDialog.tsx:59` seeds `selected` once, with `useState(() => new Set(initiallySelected))`. `initiallySelected` comes from `useQuery`, which returns an empty array until it has subscribed (`packages/core/echo/echo-react/src/useQuery.ts`, `getObjects`). On a fresh mount the dialog therefore opens with nothing ticked, even when targets are already synced. Save passes that set to `setCursors`, whose `reconcileCursors` removes cursors (`reconcile-cursors.ts:73`), so saving unchanged would unlink existing targets. Established from code; not reproduced in the app.
