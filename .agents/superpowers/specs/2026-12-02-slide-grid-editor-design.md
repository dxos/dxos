# Slide grid editor

Status: draft, not yet approved. The first increment (model, component, story) is built to this document so the
design can be judged against something running.

## Intent

A deck picks one of a few named layouts (`two-cols`, `two-by-two`, …). A slide that needs more than those writes
`<Grid>` and `<Cell>` tags by hand in its markdown. That works for equal tracks and spans, and nothing else, and it
can only be edited as text.

The grid editor makes a complex layout something you build by pointing: split a cell, drag a boundary, pick how a
row is sized, type into a cell. The slide's markdown stays the one source, so the tags and the picture are two views
of the same text and either can be edited.

## Goals

1. Edit a grid of any depth by direct manipulation.
2. Split a cell into n columns or n rows, evenly spaced.
3. Size a row or column four ways: an explicit size, an even share, a ratio, or the size of what it holds.
4. Draw a different editor in a cell according to what the cell holds; text and an image to start with.
5. Keep the XML and the picture in step in both directions: an edit to either shows in the other at once.

## Non-goals

- A new document type. The XML is the `<Grid>` markup already inside a slide's markdown.
- Replacing the named layouts. They stay the default; a grid is for a slide that has outgrown them.
- Free positioning. A cell sits in tracks; nothing is placed by coordinates.

## Anti-goals

- XML a person would not write. An edit must leave markup that still reads as a layout; this rules out a flat grid
  whose every split multiplies the tracks and re-spans every other cell.
- Losing what the editor does not understand. Attributes and children it has no control for pass through untouched.

## What exists

`packages/ui/react-ui-slides` owns the dialect. `<Grid cols rows align variant>` lays down equal tracks from a count
of 1 to 12, `<Cell colSpan rowSpan>` and `<Card>` cover them, and a grid may sit inside a cell. Tags are recognized
only in markdown HTML blocks, so a tag needs a blank line between it and the markdown it wraps, and a line indented
four spaces is code. The serializer writes one tag per line with blank lines around content, and indents what each tag
wraps by two spaces; the dialect takes that indentation out again before markdown reads the slide (`unindentGrids`:
a tag line loses all of it, the lines between two tags lose what they share up to their depth), so a grid written
without indentation, as decks have them, reads as before.

## Approaches

1. **Nested splits (chosen).** A cell holds markdown or exactly one grid. Splitting a cell replaces what it holds
   with a grid of n cells, the first keeping the content. `cols` and `rows` take either a count, as today, or a track
   list. Splits are local edits, the XML reads as the layout does, and nested grids already render.
2. **Flat tracks and spans.** One grid for the slide; a split adds tracks to the whole grid and widens the span of
   every cell it does not touch. A single 2D grid aligns everything to shared lines, which nested grids cannot, but
   the markup stops being readable after two splits, which the anti-goal forbids.
3. **A separate grid object.** A typed ECHO object the slide refers to. Clean to edit, but it leaves two sources for
   one slide and makes a deck's markdown no longer portable.

Spans stay in the language and round-trip, so a deck written the flat way keeps rendering and can still be edited.

## The language

```xml
<Grid cols="2fr 1fr">

<Cell>

# Markdown, edited in place

</Cell>

<Cell>

<Grid rows="auto 1fr 1fr">

<Cell>

![logo](logo.png)

</Cell>

<Cell>

</Cell>

<Cell>

</Cell>

</Grid>

</Cell>

</Grid>
```

A track is one of:

| Written | Means                                                 |
| ------- | ----------------------------------------------------- |
| `1fr`   | a share of the space left; `2fr 1fr` is a 2:1 ratio   |
| `auto`  | the size of what the track holds                      |
| `640px` | an explicit size, in the slide canvas's own pixels    |
| `3`     | a count: three even tracks, the same as `1fr 1fr 1fr` |

A list whose tracks are all `1fr` is written back as its count, so an untouched grid keeps the form it has today.
`rows` left out means rows are implied by the cells and share the height evenly, as now.

## The model

```ts
type GridTrack = { unit: 'fr'; value: number } | { unit: 'px'; value: number } | { unit: 'auto' };

type GridCell = {
  // `undefined` for content written straight inside a grid with no tag around it.
  tag?: 'cell' | 'card';
  attributes: Record<string, string>; // everything but what the model lifts out, in written order
  content: string | Grid; // markdown, or exactly one nested grid
};

type Grid = {
  cols: GridTrack[]; // one `1fr` when unstated
  rows: GridTrack[]; // empty when unstated
  attributes: Record<string, string>; // `align`, `variant`, and anything unknown
  cells: GridCell[];
};
```

The text is the state. The component parses it on every change, an edit produces a new grid, and the grid is written
back over the range it was read from; text before and after the grid is never touched. A cell is addressed by its
path of indexes from the root, so no identity has to survive a re-parse.

Parsing a cell's content keeps it exact apart from the two newlines the serializer puts on each side, so typing in a
cell never comes back altered and the caret never jumps.

## Editing

| Action                    | Effect on the model                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------- |
| Split into n columns/rows | the cell's content becomes a grid of n even tracks; a grid's only cell splits in place |
| Drag a boundary           | two `fr` tracks trade their share; an `auto` or `px` track takes the dragged size      |
| Distribute evenly         | every track on that axis becomes `1fr`                                                 |
| Size to fit               | the selected cell's track on that axis becomes `auto`                                  |
| Remove cell               | the cell goes; a nested grid left with one cell collapses into the cell around it      |
| Type in a cell            | the cell's content changes                                                             |

## Cell editors

A cell's editor is chosen by what the cell holds, from an ordered list the host can extend:

```ts
type GridCellEditor = {
  id: string;
  match: (content: string) => boolean;
  component: ComponentType<{ content: string; selected: boolean; onChange: (content: string) => void }>;
};
```

Two ship: an image editor for a cell holding one markdown image, and the markdown editor (`@dxos/react-ui-editor`)
for everything else. No `type` attribute is added to `<Cell>`; a plugin that needs one registers an editor whose
`match` reads the content.

## Component

`GridEditor` in `react-ui-slides`: `GridEditor.Root` (the text, the selection, the edits), `GridEditor.Toolbar`
(the actions above, from `MenuBuilder`), `GridEditor.Content` (the grid). It takes `value` and `onChange` and knows
nothing of slides, ECHO or plugins.

## Increments

1. Model, parser, serializer and edits, with unit tests. `GridEditor` with selection, split, distribute, fit, remove,
   boundary drag, the two cell editors, and a story with the grid beside its live XML. **This is what is shown first.**
2. The renderer reads track lists, so a presented slide draws what the editor shows.
3. The presenter's slide editor opens the grid editor on a slide's grid.
4. `PLUGIN.mdl` records what was built, with its changelog decision.
5. Next phase, from review of increment 1: the editor hovers above the cell being edited; a boundary between two
   columns or rows snaps to the even split; drag and drop between cells; multi-select.

Increment 1 also carries, from that review: undo and redo as one history across cells and tracks; arrow keys between
cells with Enter into a cell's editor and Escape back to the cell; the theme's selection colour on the selected cell.

## Open

- Whether the editor draws cells with the slide theme (true WYSIWYG on the canvas) or stays a schematic. Increment 1
  is a schematic; the answer decides how increment 3 mounts it.
- A numeric field for a track's size, for a ratio or pixel size that is awkward to reach by dragging.
- Malformed markup: increment 1 shows a notice instead of the grid until the tags balance again.
