# plugin-presenter — Design

Status: **Phases 1 and 3 implemented; code is the truth, spec in PLUGIN.mdl** (2026-10-22; Q8 slide syntax added). Items marked _agent call_ were settled by the agent
and are open to review; everything marked _user_ was decided in discussion.

## Intent

Present anything in Composer as a slide deck. A user creates a **Presentation**: an ordered list of sections,
each either a markdown slide written in place or a link to another object (document, canvas, sheet, …). Any
plugin makes its objects presentable by contributing a slide surface. A markdown document can still be previewed
as a deck directly. An assistant can turn a markdown outline into a presentation.

## Goals

1. A `Presentation` type: ordered sections, one slide each, shown in the navtree as a folder of slides.
2. A quick-preview companion that presents any markdown document split on `---`.
3. Any plugin contributes a `role=slide` surface for its schema; objects without one still render.
4. The presentation article toggles in and out of fullscreen in place, and always shows the pager.
5. One `Pager` primitive in `@dxos/react-ui`, styled consistently with `Carousel`, used by autocue too.
6. A markdown slide renderer we control: live re-render on edit, our theme tokens, our key bindings.
7. An assistant skill: markdown outline → presentation.

## Non-goals

- A WYSIWYG slide layout editor. Authoring stays in the markdown editor or the linked object's own plugin.
- Transitions, auto-animate, overview grid (reveal.js features we drop).
- Server-side or headless PDF export. Print-to-PDF only.
- A presenter view (notes + next slide + timer). Later; see Phase 6.

## Anti-goals

- Two markdown renderers that show the same markdown differently (today: reveal.js for document decks,
  ReactMarkdown for markdown slides in collection decks).
- Global CSS or global key listeners leaking out of the deck (today: reveal theme CSS; `Pager`'s `window`
  keydown).
- A slide surface that requires the presenter to know about its schema.
- Slide position shared between collaborators.

## Baseline (before Phase 1)

What the plugin did before this design; kept as context, not current guidance.

| Area            | Before Phase 1                                                                                                                     | Problem                                                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Entry           | `~presenter` companion on `Markdown.Document` and (behind `presentCollections`) `Collection`; action `SetPresenting` (Shift+Mod+P) | Collections experimental; no first-class deck object.                                                                          |
| Fullscreen      | `SetPresenting` → `DeckOperation.Adjust({type:'fullscreen'})`; containers read `layout.mode === 'solo--fullscreen'`                | No in-article toggle; exit only via ESC or the action.                                                                         |
| Document deck   | `DocumentArticle` → `PresentationShell` → `RevealPlayer` (reveal.js, `---`)                                                        | Parses once at init, global theme CSS, owns the keyboard, no pager. `----` vertical slides in PLUGIN.mdl F-2.2 not configured. |
| Collection deck | `CollectionArticle` → `PresentationShell` → `Layout` + `Pager`/`PageNumber` → `Surface role=slide`                                 | Keys gated on `PresenterContext.running`, which has **no provider**, so keys never work. Indexes refs directly.                |
| Slide surfaces  | Markdown (`SlideArticle` = `Panel` + `Slide`), Table, Drawing, File                                                                | Sheet, canvas, tldraw, outline have none; no fallback.                                                                         |
| Pager           | `Pager` (`window` keydown), `PageNumber`, `StartButton` (stories only)                                                             | Duplicates `Carousel` triggers; error-prone controlled/uncontrolled state.                                                     |
| Assistant       | None                                                                                                                               | —                                                                                                                              |

## Design

### 1. The `Presentation` type _(user)_

```ts
const Presentation = Schema.Struct({
  name: Schema.optional(Schema.String),
  // Owned `Text` sections are parented to the presentation; linked objects keep their own parent.
  sections: Schema.Array(Ref.Ref(Obj.Unknown)),
}).pipe(Type.object({ typename: 'org.dxos.type.presentation', version: '0.1.0' }));
```

- The user creates a Presentation explicitly (space "create object" menu). It is tagged as a collection item
  (`Collection.ItemTag`), so it is filed into the space's Collections like a document, and an unnamed one shows
  "New presentation". It replaces collection decks; the `presentCollections` setting and `CollectionArticle`
  are removed.
- A section is either an **owned markdown `Text`** or a **link** to any ECHO object. Owned vs linked is read from
  the target's parent (`Obj.getParent(target) === presentation`) so one array keeps the order (_agent call_).
  `Presentation.remove` deletes an owned `Text` and only unlinks a linked object. In the navtree an owned slide
  has **no** remove action: the space's undoable Delete is the only way to delete it; a linked section keeps
  "Remove from presentation", which only unlinks (_agent call_). Ownership is set explicitly
  when a slide is created (`Obj.setParent` after the ref exists), not by a `SetParent` annotation on `sections`,
  which would also adopt linked parentless objects (_agent call_).
- **Ownership wins** _(agent call)_: deleting a Presentation deletes its owned slides, even an owned slide that
  another Presentation or collection also links; linked objects owned elsewhere (or parentless) survive.
  `Presentation.isOwned` (a `Text` whose parent is the presentation) and the navtree's ownership rule (a `text`
  slide source) are the same test, so the deck, the folder and deletion agree.
- **One section is exactly one slide** _(user)_. `---` inside a section is a horizontal rule, not a slide break,
  so the navtree, the pager count and `sections` always agree.
- App graph: the Presentation is a folder node; each section is a child, labelled by its first heading (owned) or
  the object's own label (linked). An owned slide is labelled by its `name`, else its frontmatter `title`, else its first heading, else
  "Slide N". Drag-reorder in the navtree writes `sections`. Clicking a child opens that slide's own article
  (the markdown editor for an owned slide) rather than the deck _(agent call)_.
- "Add to presentation": a picker over space objects with a toggle _(user)_ that filters to schemas with a
  dedicated `Slide` surface. With the toggle off, anything can be linked and renders through the fallback chain
  (§3). The filter needs a "does a surface exist for role X and schema Y" query that does not render
  (_agent call_: a lookup helper in app-framework; confirm against its API).

### 2. One deck runtime

```ts
type SlideSource =
  | { kind: 'text'; id: string; text: Text.Text } // owned slide, rendered as markdown
  | { kind: 'object'; id: string; object: Obj.Unknown } // any linked object, Markdown.Document included
  | { kind: 'markdown'; id: string; content: string; db?: Database.Database } // a raw slide of the preview companion
  | { kind: 'pending'; id: string }; // a section whose target has not loaded yet
```

- `slideSourcesAtom(presentation)` (an atom family; `usePresentationDeck` reads it) maps `sections` to
  `SlideSource[]`, resolving each ref on its own so the order holds while targets load. A section whose target
  was **deleted** is omitted; one not yet loaded stays `pending` (_agent call_). The navtree folder reads the
  same atom, so its children are the deck's slides in deck order.
- `Deck` is rendered by `PresentationArticle`. The **quick-preview companion** _(user)_ is
  `DocumentArticle` on the shared `Deck` (reveal.js is gone), splitting the document on `---` into `markdown`
  sources that carry the document's database for embedded surfaces; nothing is persisted. The one-section-one-slide rule applies only inside a Presentation.
- `CollectionArticle` is gone. `SlideArticle` stays: it is the markdown `role=slide` surface a linked
  `Markdown.Document` renders through. `SlideEditorArticle` edits an owned slide under a 16:9 live preview.

### 3. Slide surfaces

- Role stays `AppSurface.Slide` (`org.dxos.role.slide`, `SectionData`).
- Every slide renders inside **`SlideFrame`**: a fixed 16:9 logical canvas (today's `Panel` scaling), so
  contributors design for one size.
- Contract for contributors: read-only, fill the frame, no toolbar or chrome, no global key listeners. Data:
  `{ subject, attendableId }`.
- **Fallback chain** _(user)_: `Slide` → `Section` → `CardContent` → title slide (object icon + label).
  `Section` surfaces may be editable; the frame passes the `Slide` role so plugins that honour it render
  read-only, and the frame blocks pointer edits otherwise (_agent call_).
- New contributions: sheet, canvas, tldraw (already reads the role but registers no filter), outline.

### 4. Presentation article: fullscreen toggle and pager

```
PresentationArticle
└─ Panel.Root
   ├─ Panel.Header    [+ slide] [link] ··· [⛶ fullscreen]   (hidden in fullscreen)
   ├─ Panel.Body
   │  └─ PresentationShell  (focus scope, fade, ESC in fullscreen)
   │     ├─ SlideFrame → current slide
   │     └─ Pager overlay (fullscreen only; auto-hides when idle, shows on pointer move)
   └─ Panel.Footer    status bar, centered: [⏮ ◀  3 / 12  ▶ ⏭]   (hidden in fullscreen)
```

- The fullscreen button and `F` key call `SetPresenting` / `DeckOperation.Adjust`; no new layout mode. A
  Presentation presents fullscreen on its own plank (it has no presenter companion; its article is the deck);
  a Markdown document presents through its `~presenter` companion. Fullscreen is read per object
  (`useIsPresenting`), never from the global layout mode, so toggling one deck does not remount another
  _(agent call)_.
- Keys bind on the deck's focus scope, never `window`: ←/→ step, Shift+←/→ or Home/End first/last, `f` toggles
  fullscreen, ESC exits fullscreen. `PresenterContext`, `StartButton` and `Layout` are deleted; the overlay pager lives in `Deck`, not the shell, which
  also fixes the `[ESC]` hint overlapping `Layout`'s top-left slot.
- **Current slide** _(user)_: per-user, per-deck view state in `@dxos/react-ui-attention` —
  `ViewState.define({ key: 'presenter-slide', backend: 'local', … })`, read with
  `useViewState(aspect, contextId)` where `contextId` is the Presentation's (or previewed document's) URI.
  Survives navigation and reloads; never syncs to collaborators. Operations reach it through
  `AttentionCapabilities.ViewState`. Pattern: `plugin-deck` `CompanionViewState`.

### 5. `Pager` primitive _(user)_

- New composite in `@dxos/react-ui`: `Pager.Root` (`index`, `count`, `onIndexChange`, `loop?`), `Pager.First`,
  `Pager.Prev`, `Pager.Next`, `Pager.Last`, `Pager.Count` (`3 / 12`), `Pager.Indicators` (dots), and
  `Pager.Keys` (binds keys to a given element, never `window`). Fully controlled.
- Separate from `Carousel`, which keeps its Ark/zag implementation; its `PrevTrigger`/`NextTrigger`/
  `IndicatorGroup` adopt the pager's styles (shared theme, not shared code).
- autocue has no pager on `main` (checked after autocue-ui #14028 merged); `Frame.stories.tsx` `TakeStory`
  hand-rolls play/pause, next and `n / N` and moves to `Pager`.

### 6. Markdown slide renderer (replaces reveal.js)

Research (Oct 2026): no embeddable library beats building our own. Slidev has the best authoring model but is a
Vue/Vite build tool; Marp renders HTML strings with no navigation; Spectacle brings its own styling and global
keys; reveal.js 6 still parses markdown only at init and ships global theme CSS.

**Syntax: a strict subset of Slidev** _(user)_. We render Slidev's markdown dialect ourselves, without Vue,
UnoCSS or Vite. Any slide written in the subset renders the same way in Slidev; anything outside it is rejected
by validation (assistant) or rendered as plain markdown (user edits), never silently reinterpreted. Why: models
already write Slidev fluently, so the assistant skill needs little teaching, and Slidev decks paste in.

Example slide (one Presentation section):

```text
---
layout: two-cols
class: text-center
---

# Results

<v-clicks>

- one
- two
- three

</v-clicks>

::right::

![](chart.png)

<!--
Speaker notes: the last comment in a slide (parsed and hidden now; shown by the presenter view later).
-->
```

Supported subset (v1):

| Slidev feature                                                               | Supported                                                                                                                                                                                              | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slide separator `---`                                                        | Preview companion only                                                                                                                                                                                 | Inside a Presentation each section is one slide (Q2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Per-slide frontmatter                                                        | `layout`, `image`, `background`, `class`, `title`                                                                                                                                                      | `title` is parsed and reserved (not rendered). Other keys (`transition`, `clicks`, `level`, …) ignored.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Headmatter (first slide's frontmatter)                                       | `title`, `aspectRatio`                                                                                                                                                                                 | Preview companion only; a Presentation stores these as fields (_agent call_: added when first needed).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Layouts                                                                      | `default`, `cover`, `center`, `section`, `intro`, `end`, `fact`, `statement`, `quote`, `two-cols`, `two-cols-header`, `three-cols`, `two-by-two`, `image`, `image-left`, `image-right`, `full`, `none` | Ours, styled with our tokens; same names and slots as Slidev's built-ins, plus `three-cols` (`::middle::`, `::right::`) and `two-by-two` (`::right::`, `::bottom-left::`, `::bottom-right::`). Excluded: `iframe*` (_agent call_: revisit with a sandboxed embed).                                                                                                                                                                                                                                                                                                                                                                                   |
| Slots                                                                        | `::right::`, `::left::`, `::default::`                                                                                                                                                                 | Per the layouts that define them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Clicks                                                                       | `<v-click>`, `<v-clicks>` (`depth`, `every`), `<v-after>`                                                                                                                                              | Parsed as plain tags; no `v-click` attribute directive, no `$clicks` expressions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Speaker notes                                                                | Last `<!-- … -->` comment of the slide                                                                                                                                                                 | Markdown inside notes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Code blocks                                                                  | Language + static line highlight `{2,4-5}`                                                                                                                                                             | Click-stepped highlights `{1\|2-3}` render the first step only (_agent call_).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Vue components, `<style>` blocks, UnoCSS utilities, Monaco, LaTeX, Mermaid   | No                                                                                                                                                                                                     | Raw HTML other than the click tags, `<Surface>` and `<br>` is escaped.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| DXOS extension: `backgroundVideo`, `backgroundOpacity`, `backgroundPosition` | Yes _(user, 2026-10-22)_                                                                                                                                                                               | Per-slide frontmatter beyond Slidev: a looping, muted, autoplaying video behind the slide (and image opacity/position, which reveal decks use). Slidev ignores unknown keys, so such a slide still renders there, without the video. Keeps `testing/deck.md`'s opening slide.                                                                                                                                                                                                                                                                                                                                                                        |
| DXOS extension: embedded surfaces `<Surface ref="echo:///<id>" role="…" />`  | Yes _(user, 2026-10-22)_                                                                                                                                                                               | Renders any ECHO object inside a slide through the app's surfaces, e.g. a live table or drawing beside text. `ref` is the object's ECHO URI (`echo:///<id>`, or `echo://<space>/<id>`); `role` defaults to `slide` and falls back like linked sections (`slide` → `section` → `card` → title). Allowlisted like the click tags (all other raw HTML stays escaped); placed in a layout slot it fills that slot. The editor offers it via "Insert object" (_agent call_ on syntax and role names). `![label](echo:///<id>)` is shorthand for the same embed (an image alone in its paragraph fills the slot). Slidev shows it as an unknown component. |

Pipeline: `remark-parse` + `remark-gfm` + `remark-frontmatter` → a small remark plugin that (1) takes the trailing
HTML comment as notes, (2) splits the tree on `::slot::` paragraphs, (3) turns `<v-click*>` html nodes into
click-group nodes → `remark-rehype` → `hast-util-to-jsx-runtime` (React elements, no `innerHTML`) → the existing
code highlighter. Layouts are React components receiving `{ frontmatter, slots, clickStep }`.

- The preview companion splits a document on `---` using Slidev's rule (a `---` followed by a YAML block and a
  closing `---` is that slide's frontmatter). _Agent call:_ evaluate `@slidev/parser`'s pure string parser for
  this split before writing our own; use it only if it runs in the browser without Node built-ins.
- Clicks drive the pager: → advances the click step before moving to the next slide; the pager count stays in
  slides.
- Migration: rewrite reveal syntax in `testing/*.md` (`<!-- .slide: -->`, `<!-- .element: class="fragment" -->`,
  `notes:`) to the subset; `RevealPlayer` stays behind a setting until parity, then is deleted with its
  dependency. Today's `Slide.tsx` frontmatter (`layout: fullscreen|columns|rows` + `image`) maps to `image`,
  `image-left`/`image-right` and `default`.
- Print: a print stylesheet, one slide per page, all clicks revealed.

**Themes** _(user, 2026-10-22)_. A deck has one theme, applied to every slide as `--slide-*` CSS variables
(background, text, accent, code surface, separator, body/heading/code fonts) that the layout and node classes
read.

- Built-in: `default` (app tokens; follows the app's light/dark mode), `light` and `dark` (force a mode by setting
  `color-scheme`, since the tokens use `light-dark()`; the code highlighter gets the mode through its
  `themeMode` prop), and `serif` (serif body and headings).
- Chosen by `theme:` in the first slide's headmatter, as in Slidev (whose `theme:` names an npm package; ours
  names a built-in, and an unknown name falls back to `default` with an issue).
- A Presentation's `theme` setting (`SlideTheme.Settings`: name plus accent, background, text color and font
  overrides) wins over headmatter. Linked object slides are painted with the same variables, so their surfaces
  follow a forced mode.
- Overrides accept only plain colors and font lists (_agent call_): they reach inline styles from synced data.

### 7. Assistant skill _(user)_

- `PresenterSkill` (`src/skills/`), contributed via `AppCapabilities.SkillDefinition` and attached to the
  `Presentation` type only through `Skill.SkillsAnnotation`. `agentCanEnable: true` covers "make a deck from this
  outline" before any presentation exists. Not attached to `Markdown.Document`.
- Tools (_agent call_):
  - `CreatePresentation({ name, slides: string[], target? })` — the model expands the outline into one DSL
    string per slide; the operation validates each (unknown layout, empty slide) and creates a Presentation
    with one owned `Text` per slide.
  - `AddSection({ presentation, object | content, index? })` — link an object or add an owned slide.
  - `ListLayouts()` — the supported Slidev subset (layouts, slots, frontmatter keys), so the instructions
    don't embed it. Instructions tell the model to write Slidev markdown within that subset.
  - `PresentObject({ object })` — wraps `SetPresenting`.
- Input: any markdown outline (headings, bullets); `Outline` (`org.dxos.type.outline`) checklists accepted too.
- Eval: one `assistant-evals` eval with memoized fixtures (outline → presentation; checks slide count and
  layouts).

### 8. Slide editor _(user, 2026-10-23)_

`SlideEditorArticle` edits one owned slide of a Presentation. Markdown documents keep plugin-markdown's editor
and the deck preview in their companion (Q11); the slide tools may move into that toolbar later.

- **Toolbar** (Q10), in the panel header. _Agent call:_ two rows, slide tools above formatting, since each
  `Toolbar.Root` is a full-width scroll container and two cannot share a row:
  - _Formatting:_ the shared `EditorToolbar` from `@dxos/react-ui-editor` (headings, emphasis, lists, code, link).
  - _Slide:_ a layout picker that writes the `layout:` frontmatter (thumbnails of the 16 layouts); insert a click
    step (`<v-click>` / `<v-clicks>`); insert a column break (`::right::`, offered only for layouts with slots);
    insert an object (`<Surface ref>` through the object picker); background image or video
    (`image` / `backgroundVideo` frontmatter); speaker notes (the trailing HTML comment).
  - _View:_ markdown or slide; previous and next slide of the deck; "Present from here", which
    opens the deck fullscreen at this slide.
- **Markdown or slide** (Q9; _user, 2026-12-04_), switched in the toolbar and kept per user in view state:
  - _Markdown_ (default): the slide's markdown in the editor.
  - _Slide_: the slide's region editor (§10), a box per region of its page. The markdown editor stays mounted,
    hidden, and every region edit is a change made through it, so both modes share one undo history.
  - The rendered slide also shows in the plank's companion, beside either mode, at full height.
- **Cursor sync** (Q12), between the markdown editor and the companion's preview, both ways:
  - _Editor → preview:_ with the cursor inside a `<v-click>` or `<v-clicks>`, the preview reveals up to that step;
    in a slotted layout the slot holding the cursor is outlined.
  - _Preview → editor:_ clicking an element in the preview moves the caret to the start of its source (no range). The parser keeps each
    node's source offsets (mdast `position`) as a `data-source` range on the rendered element; frontmatter
    offsets are added back so ranges index the whole slide.
- _Agent call:_ toolbar edits are plain text changes through the editor view (one undo step each), and the
  frontmatter is rewritten through the YAML parser so comments and key order survive.

### 9. Slides as objects _(user, 2026-10-24)_

A section was always one slide, so `Presentation.sections: Ref<Obj>[]` becomes `slides: Ref<Slide>[]`, and the
slide becomes an object of its own:

```ts
Presentation@0.2.0 { name?, description?, slides: Ref<Slide>[], theme? }
Slide@0.1.0 { content: Ref<Obj>, title?, hidden?, notes?: Ref<Text>, image?: Ref<MediaArtifact> }
```

- **Ownership** _(user)_: Presentation → Slide → owned `Text`. Removing a slide deletes the Slide and its own Text;
  a linked object is only unlinked.
- **Metadata** _(user)_: what applies to any content lives on the Slide (`hidden`, `notes`, `image`, `title`), so a
  linked object can be hidden or given an image; `layout` and `background` stay in markdown frontmatter, and an
  export writes the Slide fields back as frontmatter (`hide:`, `image:`, notes comment).
- **Image** _(user)_: a ref to a plugin-studio `MediaArtifact`, generated with `StudioOperation.Generate`; the slide
  background resolves the artifact to its image. `GenerateSlideImage(slide, prompt)` is the skill's slide tool; a
  markdown slide whose layout places no image switches to `layout: image`.
- **Assistant context** _(user)_: opening a slide opens its `Slide`, so the chat companion's subject is the Slide and
  `SkillsAnnotation` on the type enables the presenter skill; the skill reaches the content and the presentation
  from it.
- **Migration** _(agent call)_: `Presentation@0.1.0 → 0.2.0` wraps each section in a new `Slide` (its `Text` re-parented
  to the Slide) and lifts `hide: true` into `hidden`; creating the Slides needs the migration's `onMigration` hook,
  since `transform` only rewrites the object's own data.
- **Prototype** _(user)_: a story of the slide editor beside the assistant companion, with a mocked AI service whose
  scripted reply calls the real `GenerateSlideImage`, and a stub image provider; the play asserts `slide.image` is
  set and the preview shows the image.

### 10. Templates _(user, 2026-12-03)_

A slide's page is a **template**: tracks and named regions drawn once, in the template editor, and filled by many
slides. The slide editor fills and merges regions; it never moves a line. This replaces the track-editing grid editor
of Phase 7 (`.agents/superpowers/specs/2026-12-02-slide-grid-editor-design.md`), in which each slide split its own
page. A template may still nest, a grid in a cell (user, 2026-12-03), but the lines are the template's, so every
slide on it shares them.

**Goals** _(user)_

1. Harden the template editor and keep it generic: a component that makes arbitrary grids, with no presenter in it,
   whose result can also be written out as a DOM hierarchy with Tailwind classes.
2. Rebuild the slide's grid editor on a template: edit cells (text, images) and merge cells of the template, but not
   the template.
3. A slide looks the same edited and presented, guides aside: content does not move.
4. Next: the named layouts (`two-cols`, …) become real templates, and the DXOS deck in plugin-debug's space
   template uses them.

**Model**

```ts
GridTrack { unit: 'fr' | 'rem' | 'px' | 'auto', value, role?: string }
GridCell  { id, name?, col, row, colSpan, rowSpan, role?: string, align?, justify?, classNames?, grid?: Grid }
Grid      { cols: GridTrack[], rows: GridTrack[], cells: GridCell[] }
Template  { ...Grid, name?, width = 2560, height = 1440, unit?: number }
```

- **Nested inline** _(user, 2026-12-03; reverses the flat ruling of the day before)_: a cell may hold a grid of its
  own. _Agent calls:_ only a cell with no grid is a region; a region's name is unique across the whole tree, and a
  second cell of a name is reported as an issue and dropped when the page is read; a slide's markup stays `::a1::`
  whatever the depth; a slide joins only neighbouring regions of one grid; a region in a grid takes its text size
  from the cell that holds the grid unless it states its own.
- **Size** _(user)_: `width` and `height` are settings with defaults (a slide's 2560 × 1440); one `rem` is 16 of
  those pixels. The aspect ratio follows from them. A grid in a cell has no size of its own: it has its cell's.
- **Regions** _(user)_: a template states its tracks and its named regions. A track no region covers is space
  (a gutter, a gap); a slide cannot put anything there.
- **Region properties** _(agent call)_: `align` and `justify` place a region's content (`start | center | end`),
  `role` picks the theme's text size, and `classNames` passes literal Tailwind classes through. The named layouts
  need all four (a centred `fact`, the text of `image-left` centred beside its picture). The columns of `two-cols`
  start at the top _(user, 2026-12-03: "by default columns should be top aligned (not centered)")_.
- **Units**: a template writes only `fr` and `rem`, so its sizes are known without measuring. `px` and `auto` are
  for the `<Grid>` a slide writes in a region, which is drawn by the same view.
- **Unit of the guides** _(user, 2026-12-03: "the grid unit should be a property; default is 1 rem")_: `unit` is how
  far apart the lines are that a dragged guide is put on, in `rem`; absent means 1. _Agent call:_ it is kept on
  `Template`, not on `Grid`, as told: the generic editor takes it as a prop, so nothing in the grid model needs it.
  It would move to `Grid` only if a grid in a cell, or the table editor to come, needs a unit of its own that
  travels with the data.
- **A track's size is typed on the ruler** _(user, 2026-12-03: "how do you change that ratio", then option 1,
  "both")_: two columns a gutter divides share no guide, so no drag changes their ratio. A double click on a
  track's size, or Enter on the track, opens it to be typed (`2fr`, `20rem`, `320px`; a number alone keeps the
  unit), in the generic editor (`parseTrackSize`, `setTrackSize`, `setGridTrackSize`). The shares take what is
  left; with none left the next main track becomes `1fr`, so the tracks still fill the page. _Agent call:_ double
  click, not the single click first offered, because a click already selects the track.
- **ECHO** _(user)_: a custom template is an ECHO object the slide refers to, so editing it changes every slide on
  it. _Agent call:_ the Effect Schema lives with the editor and stays free of ECHO; the ECHO type wraps it in
  plugin-presenter (`Template@0.1.0`), where the first consumer is. ECHO holds the recursive schema with no cast.

**Resizing** _(user, 2026-12-03: "dragging the right edge always resizes the column"; "when resizing a column
that has a fr designation, change to units of rem (based on properties) and snap to 0.5fr units")_: a guide sizes
the track before it and writes no other track anew.

- The track is written in `rem`, a whole number of the unit, whatever it was: a column in `fr` that is dragged
  becomes one in `rem`. The tracks after it keep what they state and move along, and the other shares give way in
  proportion.
- The lines where the track would be a multiple of half a share of the others (`0.5fr`, `1fr`, `1.5fr`) are
  magnetic: near one the guide takes it and the track is written in `fr` _(user: "not real numbers")_. With two
  `1fr` columns those lines are a third, a half, three fifths and two thirds of what the two share.
- A stated size takes a whole number of units. The shares give way together _(user: "1", both columns evenly)_, so
  the columns either side of a gutter keep their ratio when the gutter's right edge is dragged.
- Where no share follows the guide nothing after it can give way, and the track after it changes: the guide after
  the last main column sizes the right gutter. In a grid with no share the two tracks the guide divides trade.
- _Agent calls:_ a main track a drag left in `rem` is a share again on such a line, so a drag can be taken back; a
  track with a role (gutter, header, footer) never is. Every guide still takes the middle of the page and the
  mirror of another guide, where the tracks can give that line. A stated size goes down to one unit, since a
  gutter is narrower than a column may be. An arrow key moves a guide one unit. "Distribute evenly" writes sizes
  on the unit while a share is left to take the difference, and one share each where the picked tracks are the
  main tracks that share the space. A size typed on the ruler is as typed.
- Built twice before the same day and corrected by the user each time: any fraction of a share (`1.566fr`), then
  half shares only with no `rem` (the guide then stood on no line of the unit).
- This replaces the first rule (2026-12-02), under which main tracks that were no longer whole shares of each
  other were all rewritten in `rem`.

**Two layers, two packages** _(user, 2026-12-03: "we should factor out the generic grid editor independent of the
template")_

The generic layer is `@dxos/react-ui-grid-layout` (private until it has a publisher); the template stays in
`@dxos/react-ui-slides`, which depends on it. The grid package imports nothing of pages, slides, regions,
presentations or roles, and cannot: it does not depend on the slides package. Its labels are its own translations,
under `grid.*`, which a host registers beside the slides package's.

| Layer    | Model, with no React                                                                                    | Components               |
| -------- | ------------------------------------------------------------------------------------------------------- | ------------------------ |
| Grid     | `@dxos/react-ui-grid-layout/model`: `Grid`, `GridCell`, `GridTrack`, `SizedGrid`, pure edits, tree, export | `GridView`, `GridEditor` |
| Template | `@dxos/react-ui-slides/dialect`: `Template`, page size, unit, edge tracks, roles, `templateRegions`     | `TemplateEditor`         |

- `GridView` (`Root`, `Cell`, `rectStyle`) is the one drawing of a grid: a real CSS grid. A grid with a size writes
  its tracks as shares of that size, so nothing a cell holds moves a line; a grid without one writes CSS track
  lists (`minmax(0, 2fr) 16px auto`); with no grid at all it is the bare grid element a counted `<Grid cols="3">`
  needs. A grid in a cell is another `GridView.Root` in a `GridView.Cell`. A page, the grid a slide writes, the
  frames of the slide editor and the grid editor's page all draw through it, which is what makes goal 3 hold.
- `GridEditor` (`Root`, `Toolbar`, `Content`) edits any grid: guides, cells, cell properties, keyboard, undo, a
  grid in a cell (divide a cell, enter by double click or Enter, leave by Escape, a path line says where you are).
  It takes its size from its container, or `size`; `rem` (pixels) and `unit` (rem, default 1) are props. Its root
  value keeps whatever else the host put on it, and a value that comes back from a store is known by what it says,
  so the history survives the round trip.
- `TemplateEditor` composes `GridEditor` and adds only what a page has and a grid has not: page size, unit, edge
  tracks (header, footer, gutters) and what a cell is for. It re-implements no edit; size and unit changes are
  steps of the grid editor's one history.
- `gridToTailwind` and `gridToHtml` write the same hierarchy as nested elements with literal classes
  (`grid grid-cols-[10rem_1fr_1fr_10rem]`, `col-start-2 col-span-2`) _(user)_. Generated at build or copy time
  only: Tailwind does not compile class names made at run time, so at run time tracks are inline styles.
- **Package** _(user, 2026-12-03)_: the generic layer's package is `@dxos/react-ui-grid-layout`.
  `@dxos/react-ui-grid` (the dx-grid data grid) is not renamed, and the types keep their names (`Grid`, `GridCell`,
  `GridTrack`, `GridView`, `GridEditor`). Moved on 2026-12-03, ahead of its second user, the markdown table editor
  (see TASKS.md, Later), which cannot depend on the slides package. Entries: the root (model, `GridView`,
  `GridEditor`, `useHistory`), `/model` (the model alone, for a schema or a parser) and `/translations`. Neither
  the slides package nor its `/dialect` entry exports the grid any more; a caller imports it from its own package.

**A slide on a template** _(agent calls, for review)_

- **Which template:** frontmatter `layout: <name>` names a built-in template, as today. A custom one is the
  `Slide`'s `template`, a reference to a `Presentation.Template` the presentation owns (`templates`), read by
  `useSlideTemplate` as the slide's `image` is. _As built; the first draft named it in frontmatter
  (`template: echo:///<id>`), which would tie a slide's markdown to a lookup the renderer cannot make alone._
- **Content keyed by region:** Slidev's slot markers, for any cell name. `::right::` starts the region `right`;
  what comes before the first marker goes to the cell named `default`, else the first cell in reading order. A
  merge is a marker naming several regions, `::left+right::`, valid when their bounding box touches no other
  region. A built-in layout's slots are its regions, so decks as written keep working and stay Slidev-compatible.
  What is written under a marker that names no cell is drawn after the leading cell's content, so a slide read
  without its template still says everything.
- **Grid pages:** `gridTemplate({ cols, rows, title?, gap?, block?, fill? })` makes a page of even cells inside
  the slide's margins, named as a spreadsheet names them (`a1`, `b2`), under a title row whose cell is `default`.
- **`<Grid>` inside a region** stays for what flows (a row of cards, the flow variant). It is drawn by `GridView`,
  as a template is _(user, 2026-12-03: one grid implementation)_. `cols` and `rows` take a count (`cols="3"`) or a
  track list in `fr`, `rem`, `px` or `auto` (`cols="2fr 1fr"`, `rows="8rem auto"`). `GridEditor` for slide markup
  and its edits (`grid-edit.ts`) are removed, and so is the markup's own tree and writer, which only they used.
- **What the slide editor loses:** split, drag a boundary, make even, size to fit. They are template edits now.
  An `auto` track has no equivalent: a template's sizes are known without measuring.

**Edited equals presented** _(user)_: one renderer. _Agent call:_ every region is drawn by the presenter's own
fragment renderer, and only the region holding the caret is an editor, set in the slide's type as today. A story
test fails when any region's content box differs by more than half a pixel between the two modes; `NestedTest`
holds a page with a grid in a cell to the same half pixel.

**Named layouts as templates** _(user)_: each of the 18 layouts is a `Template` whose regions are its slots; the
frame's padding and the gaps between columns become gutter tracks, so two layouts of one deck share lines. `bleed:`
picks a variant with no gutter on that side.

**As built** _(agent calls, 2026-12-03, made while the user was away; each is open to review)_

- `layoutTemplate(layout, bleed)` is the table of built-in templates; `MarkdownSlide` draws every slide through
  `TemplateView`, and `none` alone has no template. `::left::` fills `default` on a layout with no `left` cell.
- A template sizes every track itself, so the title row of `two-cols-header` is 8rem (one line of a title) where it
  was as tall as its content, and a centred layout is one cell of the content area with its content centred in it.
- `SlideEditor` (`Root`, `Toolbar`, `Content`) draws the real `MarkdownSlide` and lays region frames over it: select,
  type in place, join and take apart regions, undo. It edits a slide on a named layout by the layout's template.
- A region is given to a picture by one image whose title says how it fits (`![alt](src "cover")`, or
  `"contain"`); `SlideEditor.Image` sets its address and fit and takes it out. An image with no such title is
  drawn as markdown draws it, so slides already written do not change.
- The DXOS deck (`plugin-debug/src/samples/cloudflare`): `templates.ts` holds four pages (`cards-4x2`, `cards-3`,
  `rows-4`, `points-2x5`), `deck.ts` names one per slide, and `makeStudioDeck` makes each an object the
  presentation owns. `stack` joins `a1+b1` for the card that leads. No slide of the deck writes `<Grid>` or `<Cell>`.
- `thesis` sets its ten points at 60px (`studio-bullets-medium`) with solid lines (`studio-lines-tight`), and fits
  them to its cells with `autosize: true`: at the deck's 64px they do not fit a slide, which the `<Grid>` version hid
  by overlapping them.
- **`autosize: true`** in a slide's frontmatter shrinks its body to fit (`MarkdownSlide/autosize.ts`). The slide
  measures each region against its cell and searches for the largest scale, from 1 down to 0.5, at which none
  overflows; it writes the scale as `--slide-autosize`, which what each region holds, but its headings and its
  embeds, reads as `zoom`. An embed is left out because `zoom` multiplies down the tree, so a slide embedded in one
  that shrinks could not set its own size back. The fit runs again when the slide's content or theme changes, when a
  hidden slide gets its size, and when a font (the document's `loadingdone`) or a picture arrives. A body that fits
  at no scale down to 0.5 stays at 0.5 and over its cell. A theme needs no rule of its own for it, since `zoom`
  scales whatever size the theme set.

**In the app** _(user, 2026-12-03)_

- **The region editor replaces the slide preview**, under the markdown editor (the split) and beside it (the
  plank's companion). Markdown stays the source of truth: a region's edit is written to the slide's text. A
  read-only host keeps the plain preview. _Agent calls:_ in the split an edit is a change made through the markdown
  editor, so that editor's undo takes it back and carets keep their place; in the companion, which has no editor
  to reach, it is a minimal change to the text. The region editor keeps an undo of its own in both.
- **Cursor following is kept.** The click group's step is revealed and the caret's slot outlined, as before. A
  frame stands over the slide, so the frame looks under the pointer for what was clicked and asks the editor to put
  its caret there. _Conflict:_ that click also gives the markdown editor the keyboard, as it always did, so after a
  click the region's keys (Enter, Delete, undo) go to the markdown editor; a region is opened by double click and
  joined or split from its toolbar.
- **A template opens in its own plank** as `TemplateEditor` (`TemplateArticle`), and its edits are written to the
  stored page (`Presentation.setPage`, only the fields that differ). It is listed under its presentation in a
  `Templates` folder. _Agent call:_ the folder is not an object, because rearranging a presentation's children
  writes its `slides`, and a page among them would be written there too.
- **Templates are added and removed in the app** _(user, 2026-12-03: "add and remove (can't remove defaults); edit
  creates a new template since we can't edit the defaults")_. Every presentation has the `Templates` folder, which
  lists the pages it keeps and then the layouts every presentation has (`DefaultTemplate` nodes, which are not
  objects, so nothing renames or deletes them). The folder's `New template` action
  (`createTemplateActionsExtension`) adds the default page with `Presentation.addTemplate` and opens it. A page the
  presentation keeps is deleted by the space's own Delete (`SpaceOperation.RemoveObjects`), and undo gives it back.
  A layout opens in `TemplateArticle`, the article of a kept page too: the first edit adds a copy of the page, named `<layout> copy`, and
  the plank writes to that copy from then on. _Agent calls:_ the slides that name a deleted page keep naming it, so
  undo restores them, and meanwhile they are drawn on their layout (a deleted object reads as none). The plank that
  made a copy stays where it is rather than opening the copy's own plank, because a drag reports many edits and a
  new plank would end it; closed and opened again, it shows the layout as it always was. _Cost:_ 17 layouts are
  listed under every presentation.
- **A slide is given a page in the layout picker** _(agent call, 2026-12-03; key decided by the user,
  2026-12-04)_. The picker of the slide toolbar lists the pages the presentation keeps (`templatesAtom`) ahead of
  the layouts, each thumbnail drawn on the page itself with its regions named. Picking a page writes its name (its
  id where it has none) as the slide's `layout:`, as picking a layout writes the layout's, so the markdown always
  says what the slide is drawn on and the editor's undo takes a pick back. `findTemplate` matches the name without
  regard to case, and a kept page wins over a built-in layout of the same name, which is how an edited copy of a
  layout (named after it) takes the layout's place. `Slide.template` is gone; no release shipped it, so nothing is
  migrated.
- **Every template has a URL** _(agent, 2026-12-04)_. A template in the `Templates` folder declares its own URL
  binding, keyed `template`, whose resolver finds the template's presentation (a kept page's parent, or the
  presentation id a built-in's `layout-<layout>.<presentationId>` segment carries) and builds the node path under
  it. App-graph's `UrlBinding.represents` lets this binding claim a node under `collections` ahead of the space's
  broader `object` binding, which would otherwise resolve the URL to the presentation.

**The markdown table editor** _(user todo, 2026-12-03; built by `agent:claude-code` for `user:richburdon`)_

The second user of the generic grid. A GFM table is drawn in a writable markdown document as its editor, in place.

- **How it appears** _(agent decision, 2026-12-03, by `agent:claude-code` for `user:richburdon`; the user had not
  answered)_: in place, and limited to what GFM can store. The other answers were behind a button, or both.
- **Model** (`@dxos/ui-editor`, React-free): `MarkdownTable` is `{ header, align, rows }` as an Effect Schema.
  `parseTable` reads it, `serializeTable` writes columns of equal width with the alignment in the delimiter row, and
  the edits set a cell, and insert, remove and move a row or a column, and align a column. The drawn table of a
  read-only document reads the same model, so it now applies alignment. The header states the columns, as GFM
  has it: a row's cells past the header are kept and written back, and are no column and are not drawn. A pipe in
  a cell is escaped by the rule the markdown parser reads, whatever backslashes come before it.
- **Grid** (`tableToGrid`): one `auto` track for each column and each row, one cell on every crossing, the column's
  alignment as the cell's `justify`. The grid holds the table's shape and never its text.
- **What GFM cannot store is switched off**, by two generic options of `GridEditor`: `omit` leaves out parts of the
  editing (`tracks`, `cells`, `nesting`, `alignment`, `history`), and `fitted` draws the cells live at the size of
  what they hold, then lays the rulers and frames over the lines the browser arrived at. The table editor omits
  all five, so no edit of the grid comes back: every edit is made on the table and the grid is drawn from it again.
  _Changed from the plan_, which had grid edits turned back into table edits; with nothing left to edit on the grid
  there is nothing to turn back.
- **Editing**: click a cell and type; the text is written when the cell is left, to the cell it was typed in:
  the cell is followed from the table as it read when the typing began to the table as the document holds it
  (`followTableCell`), by the rows and the columns the two start and end alike with. A row or a column a peer puts
  over it moves it, a cell a peer changes beside it leaves it where it is, and a row or a column a peer moved is
  found by what it reads; one moved and changed at once is the one left when the rest are found. The text is
  dropped when the cell's row or column is gone, or is a changed one among rows or columns that came or went. A key of a text being composed
  (an input method's Enter or Tab) is the composition's and moves nothing. Tab and Shift-Tab move between
  cells, Enter moves down, Escape drops what was typed and returns to the text. Tab in the last cell adds a row and goes to its first cell _(user, 2026-12-03)_; the text and the row are each one step to take back. The arrow keys move between cells
  _(user, 2026-12-03)_: up and down always, left and right once the caret has no text left to cross. A cell a key
  arrives at has the caret at the end of its text, with nothing selected _(user, 2026-12-03, changed from the
  whole text selected)_, so right goes straight on and left crosses the text first. A block of cells is selected _(user, 2026-12-03)_ by
  Shift with an arrow, a click with Shift, or a press dragged across cells; it grows from the cell with the focus,
  which keeps it, with the caret after its text and none of the text shown as selected _(user, 2026-12-03, changed
  from the whole text selected; so typing goes on from the caret, where it had taken the text's place)_. Delete empties the block, copy takes it as tab-separated text, and the toolbar acts on every row
  and column of it, each as one change. _Agent calls:_ what a block does, and that typing or Escape gives it up.
  Paste into a block is not built. The toolbar adds, moves and removes the selected cell's column or row, and
  aligns the column with three buttons, left, center and right, of which the one on is the column's alignment
  _(user, 2026-12-03, changed from a menu)_; _agent call:_ the button that is on clears the alignment, since the
  menu's "none" has no button. The header row has the background a drawn markdown table gives it
  _(user, 2026-12-03)_.
- **A handle for the column and the row under the pointer** _(user, 2026-12-03: "rather than showing the
  top/right hover row/column, show a hover menu at the appropriate row/column")_: one over the column and one at
  the right of the row, and no other: the same round icon button for both, at the middle of the column and of
  the row _(user, 2026-12-03, changed from a bar as long as the track)_. A press selects the column or the row and opens a menu that adds, moves or
  removes it, each item with an icon _(user)_. `GridEditor.Content` takes `trackActions`, the menu of one track;
  the toolbar's menus and the handles' list the same actions (`useTableActions`). The header stays the header
  _(user)_: its menu only adds a row below; it is not removed either _(user, 2026-12-03)_, since the row under it would then be the header. _Agent calls:_ the toolbar's menu of rows says the
  same while the selection takes in the header row; a handle stays drawn while its track is selected or its menu
  is open; the focus in a cell alone draws none, since the toolbar serves the keys (with the keyboard's focus on a handle itself, every handle is drawn, so Tab reaches each); each handle is named ("Row 2") for a
  screen reader. The row under the header does not move up into the header's place _(user, 2026-12-03)_. A menu lists only what it will do _(agent call, on the user's "check similar column/row actions to make sure they make sense")_: an edit that cannot be made is left out, not greyed, so the first column has no move left, the last column and the last row no move on, and nothing removes every column or every row; a column's items say left and right, as a row's say up and down; of several columns or rows the items say so ("Remove rows").
  _Bug fixed (user, "the hover row above the table isn't clickable"):_ the toolbar's padding lay over the
  columns' handles and took their press; the table is now drawn over that padding, so a press there is the
  handle's. _Bug fixed (user, "hover menu buttons now disappear before i can click them"):_ the round button left
  a gap between the table and itself where the pointer was over neither, and the handle went; a handle now takes
  the pointer over the whole of its track, flush with the table, and only its round button is drawn.
- **The caret crosses the table** _(user, 2026-12-03)_ as it crosses lines of text. From the text, a key that would
  step over the table goes into it: down into the top row and up into the bottom row, at the cell under or over
  the caret; right from the end of the line before into the first cell, left from the start of the line after
  into the last. In the table, left and right go on from the end of a row to the start of the next, and a key at
  the table's edge goes out to the line there; a table at the start or the end of the document has no line to go
  out to, and the key stays. `tableEditorWidgets` takes `onEnter` and binds the arrows ahead of the widgets' own
  block keys, which put the focus in a block's first stop whichever way it is entered; `leaveTable` takes the
  crossing. _Found on the way:_ those block keys had been putting the focus in the table's toolbar, which is not
  shown, so the caret stopped over a table; each cell is now a stated focus stop.
- **Nothing but the table takes space** _(user, 2026-12-03: "hover should be over the content, don't reserve
  space")_. The toolbar is shown only while the table is in use: the focus is in it, or in a menu it opened _(user,
  2026-12-03: "table hover toolbar should not be visible if the cursor is not inside", changed from shown under
  the pointer too)_. The pointer alone shows a handle only, at the column and the row it is over; both lie over
  what is around the table: a column's handle on its top edge, a row's on its right, the toolbar over them. The
  selection is given up when the use ends. Alt+F10 in a cell goes to the toolbar with the cell still selected, and
  Escape there goes back to the cell. The table's lines are fainter than a laid-out grid's _(user, 2026-12-03)_:
  `border-separator-subtle` on a fitted grid.
  The rulers are a third generic option of `GridEditor`,
  `rulers='hover'`, under which a fitted grid keeps no space for them; a ruler that states no size is 16px
  deep, and the rows' ruler of a fitted grid is after the grid, since before it a document may have no room. The
  one pixel the grid's outer line is drawn in is kept: without it the editor cut the table's left line off
  _(user, 2026-12-03: "the left edge is missing")_. _Agent calls:_ the toolbar floats too, since a ruler with no space of its own would lie on a toolbar that
  kept its row; over a table at the start of the document the toolbar is drawn under the table, where it is not
  cut off. _Cost:_ while a table is in use its toolbar covers the line above it.
- **In the document** (`tableEditor()`, `@dxos/react-ui-editor`): a block widget through the editor's widget host.
  Each edit is one transaction over the table's own range (only the text that differs), so the editor's undo takes
  it back in one step and another table is byte for byte what it was. An edit is a function of the table, made
  of the table as the document holds it when it is written and never of the copy the editor drew, so what a peer
  changed meanwhile is kept; each table has a name it keeps through every change, by which an edit finds it, and
  an edit of a table that is gone writes nothing. "Edit as markdown" shows the table's source
  until the caret leaves it. A read-only document, and a table inside a quote or a list, keep the drawn table.
  A table that holds a change someone suggests is shown as its markdown, where the change is drawn
  (`tableSourceRanges`, which the suggestions fill): a drawn table would hide it.
- **A new table** _(user, 2026-12-03)_ is three columns by three rows of empty cells, with the caret in its
  first cell: the table the user's own change makes around the caret is the one whose editor takes the focus as
  it is drawn.
- **A key cannot delete a table it cannot be seen to reach** _(user, 2026-12-03: "prevent table from being deleted
  via pressing delete after the table")_: Backspace right after a drawn table, and Delete right before one, go
  into the table (its last cell, its first) and delete nothing. A selection that covers the table still deletes
  it. _Cost:_ an empty line right after a table is not removed by Backspace from its start.
- **Undo** is the document's: the grid editor's own history is omitted.
- **Published** _(user, 2026-12-03)_: `@dxos/react-ui-grid-layout` is public, since the published `@dxos/react-ui-editor` and `@dxos/react-ui-slides` depend on it.

**Decisions closed** _(user, 2026-12-03)_

1. Templates nest inline; a template draws through the one Grid and Cell implementation.
2. A dragged guide keeps rounding its track's far line to a whole unit; no fractional `rem`.
3. The title row of `two-cols-header` stays a fixed 8rem, one line.
4. The generic layer's package is `@dxos/react-ui-grid-layout` (moved 2026-12-03).
5. The editors' place in the app: as above.

**Open questions**

1. Whether the markdown editor should keep the keyboard after a click on the slide, now that the slide is edited
   in place (see the conflict above).
2. Whether the plank of a layout should change to the copy's own once its first edit has made the copy.
3. Whether giving a slide a page should be a step of the editor's undo, as picking a layout is.
4. Whether the page editor should show a track's `role` (`gutter`, `header`) and set one. No rule of the guides
   needs it: the unit already says which tracks expand.

## Phases

1. **Presentation type + runtime** — schema, create action, app-graph folder and children, "Add to presentation"
   picker (toggle off until Phase 4); `Deck`, `PresentationArticle`, `SlideFrame`; the preview companion keeps
   `RevealPlayer` until Phase 3; fullscreen toggle, toolbar and overlay pager (existing `Pager`), focus-scoped keys, view-state slide
   index; delete `PresenterContext`, `StartButton`, `Layout`, `CollectionArticle`, `presentCollections`. Reveal
   still renders markdown slides.
2. **`Pager` primitive** in `@dxos/react-ui`; presenter adopts it; `Carousel` styles and autocue `TakeStory`
   follow.
3. **Markdown renderer** for the Slidev subset (layouts, slots, clicks, notes) — **done**; reveal.js deleted (no
   setting); test decks converted; print stylesheet; embedded `<Surface>`s addressed by ECHO URI
   (`echo:///<id>`, or `echo://<space>/<id>` while that space is open) resolve through the slide's owning
   database and settle on a "Missing object" placeholder when malformed, missing or deleted.
   Known limit: `class:` frontmatter only takes Tailwind utilities that are already generated, since the
   markdown is not scanned; a safelist is a follow-up.
4. **Slide surfaces** for sheet, canvas, tldraw, outline; fallback chain; surface-lookup helper and picker
   filter.
5. **Assistant skill** + eval.
6. **Slide editor** — toolbar, split and companion preview, two-way cursor sync (§8).
7. **Grid editor** — the nested `<Grid>` editor of the spec named in §10; superseded by phases 8 to 10 and removed.
8. **Template editor** — hardened, on a generic grid editor, with grids in cells (§10).
9. **Slide editor on a template** — one renderer for edited and presented (§10).
10. **Layouts as templates** — the named layouts and the plugin-debug DXOS deck (§10).
11. **Later:** presenter view (notes, next slide, timer; single window first, second window once view state is
   confirmed to sync across windows).

Each phase updates `PLUGIN.mdl` (features, scenarios, QA, `## Changelog`) and ships with stories and tests.

## Decisions log

| #   | Question                     | Decision                                                                               | By   |
| --- | ---------------------------- | -------------------------------------------------------------------------------------- | ---- |
| Q1  | Dedicated deck object?       | `Presentation` type owning ordered sections (owned `Text` or links); navtree folder    | user |
| Q2  | Section → slides?            | One section = one slide                                                                | user |
| Q2b | Keep the document companion? | Yes, as a quick preview split on `---`                                                 | user |
| Q3  | No slide surface?            | Fallback `Slide` → `Section` → `CardContent` → title; picker toggle filters to `Slide` | user |
| Q4  | Slide index storage?         | `react-ui-attention` view state, `local` backend, per user per deck                    | user |
| Q5  | Pager vs Carousel?           | Separate `Pager`; Carousel shares styles                                               | user |
| Q6  | Skill trigger?               | Annotate `Presentation` only; `agentCanEnable`                                         | user |
| Q7  | Presenter view now?          | Later (Phase 6); notes parsed now                                                      | user |
| Q8  | Slide syntax?                | Strict Slidev-compatible subset, rendered by our own pipeline                          | user |
| Q9  | Slide editor preview?        | Split (editor above, slide below) and companion; no picture-in-picture                 | user |
| Q10 | Do templates nest?           | Inline: a cell may hold a grid; drawn by the one Grid and Cell implementation          | user |
| Q11 | Off-grid track on a drag?    | Its far line is rounded to a whole unit (default 1rem); no fractional rem              | user |
| Q12 | `two-cols-header` title row? | Fixed at 8rem, one line                                                                | user |
| Q13 | Generic grid package name?   | `@dxos/react-ui-grid-layout`; `@dxos/react-ui-grid` keeps its name                      | user |
| Q14 | Editors in the app?          | Region editor replaces the slide preview; a template opens in its own plank            | user |
| Q10 | Slide editor toolbar?        | Formatting, slide tools (layout, clicks, slots, objects, background, notes), view      | user |
| Q11 | Editor for markdown docs?    | No; Presentation slides only, slide tools may join plugin-markdown's toolbar later     | user |
| Q12 | Cursor sync?                 | Both ways: cursor reveals click steps; clicking the slide moves the cursor             | user |
| Q13 | Template to DOM?             | Inline grid styles at run time, plus an export of nested elements with Tailwind classes | user |
| Q14 | Nested templates?            | ~~No: one track list per axis~~ Superseded by the first Q10, "Do templates nest?"      | user |
| Q15 | Fixed canvas?                | Size and aspect ratio are settings with defaults                                       | user |
| Q16 | What does a slide merge?     | Named regions of the template; it cannot move a guide or add a track                   | user |
| Q17 | Where do templates live?     | An ECHO object the slide refers to; content stays text keyed by region                 | user |
| Q18 | Edited equals presented?     | One renderer, guides as an overlay, a half-pixel story test                            | user |
| Q19 | Region markup?               | Slidev slot markers for any cell; `::a+b::` merges; unmarked text fills `default`      | agent |
| Q20 | Its own package?             | Yes, moved 2026-12-03 to `@dxos/react-ui-grid-layout`, with a React-free `/model` entry | agent |
| Q21 | How does a slide name a page? | Its frontmatter's `layout:`, by the page's name; a kept page wins over a built-in      | user  |
| Q22 | Text whose marker names no cell? | Drawn after the leading cell's content, never dropped                              | agent |
| Q23 | The deck's grids of cards?   | Templates from `gridTemplate`, cells named `a1`, `b2`; a slide joins cells it needs wide | agent |
| Q24 | Remove the grid editor?      | Yes: `GridEditor` and `grid-edit.ts` go; the `<Grid>` markup and track lists stay for now | user |
| Q25 | How does the table editor appear? | In place in a writable document, limited to what GFM can store (default; unanswered) | agent |

## References

- `packages/plugins/plugin-presenter/PLUGIN.mdl` — current spec, with the attributed `## Changelog`.
- `packages/sdk/app-toolkit/src/ui/components/AppSurface/AppSurface.ts:379` — `AppSurface.Slide`.
- `packages/ui/react-ui/src/components/Carousel/Carousel.tsx` — Carousel.
- `packages/ui/react-ui-attention/src/types/ViewState.ts` — view-state aspects.
- `packages/plugins/plugin-markdown/src/skills/MarkdownSkill.ts` — skill pattern.
- Slidev https://sli.dev (syntax https://sli.dev/guide/syntax, layouts https://sli.dev/builtin/layouts) · Marp https://github.com/marp-team/marp-core · Quarto revealjs
  https://quarto.org/docs/presentations/revealjs/ · Presenterm https://github.com/mfontanini/presenterm ·
  hast-util-to-jsx-runtime https://github.com/syntax-tree/hast-util-to-jsx-runtime
