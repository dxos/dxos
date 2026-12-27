# @dxos/react-ui-grid-layout

A nested CSS grid layout: the model, a view that draws it, and an editor that changes it.

The package does not know what a grid is for. A slide template is one user of it; a dashboard or a table could be
another.

## Model

A `Grid` is a list of tracks for each axis and the cells laid on them.

```ts
import { type Grid } from '@dxos/react-ui-grid-layout/model';

const grid: Grid = {
  cols: [
    { unit: 'fr', value: 1 },
    { unit: 'rem', value: 2 },
    { unit: 'fr', value: 2 },
  ],
  rows: [{ unit: 'fr', value: 1 }],
  cells: [
    { id: 'left', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
    {
      id: 'right',
      col: 2,
      row: 0,
      colSpan: 1,
      rowSpan: 1,
      grid: {
        cols: [{ unit: 'fr', value: 1 }],
        rows: [
          { unit: 'fr', value: 1 },
          { unit: 'fr', value: 1 },
        ],
        cells: [
          { id: 'upper', col: 0, row: 0, colSpan: 1, rowSpan: 1 },
          { id: 'lower', col: 0, row: 1, colSpan: 1, rowSpan: 1 },
        ],
      },
    },
  ],
};
```

- **Track** (`GridTrack`): one row or column, sized in `fr`, `rem`, `px` or `auto`.
- **Cell** (`GridCell`): the rectangle of tracks it covers. Every cell is placed explicitly, so a track can stay empty
  as a gutter, and no two cells of a grid overlap.
- **Nesting**: a cell with a `grid` holds that grid and nothing else. A cell without one holds content.
- **Names**: a cell is known by its `name`, or by its `id` where it has none (`gridCellKey`).

`Grid`, `GridCell` and `GridTrack` are Effect schemas as well as types. The pure edits (`addGridCell`,
`moveGridGuide`, `nestGridCell`, `setGridCellProperties` and the rest) each take a grid and return a new one.

The `/model` entry holds the model alone, with no React, for code that only reads or writes a grid.

## GridView

`GridView` draws a grid as a real CSS grid. A grid in a cell is another `GridView.Root` inside a `GridView.Cell`.

```tsx
import { GridView } from '@dxos/react-ui-grid-layout';

<GridView.Root grid={grid}>
  {grid.cells.map((cell) => (
    <GridView.Cell key={cell.id} placement={cell} align={cell.align} justify={cell.justify}>
      {cell.id}
    </GridView.Cell>
  ))}
</GridView.Root>;
```

A grid that states a `width` and `height` (a `SizedGrid`) is laid out from its sizes alone, so content never moves a
line. A grid with no size takes the size it is given and sizes its tracks as CSS does.

## GridEditor

`GridEditor` edits a grid: its guides, its tracks, its cells, and the grid inside a cell. Every edit is one step of
one undo history.

```tsx
import { GridEditor } from '@dxos/react-ui-grid-layout';

<GridEditor.Root value={grid} onChange={setGrid} unit={1}>
  <GridEditor.Toolbar />
  <GridEditor.Content />
</GridEditor.Root>;
```

| Prop     | Default | Meaning                                                                                  |
| -------- | ------- | ---------------------------------------------------------------------------------------- |
| `size`   | none    | The pixel size the grid is designed at. With none it fills the editor's space.           |
| `rem`    | `16`    | How many pixels a `rem` is at that size.                                                 |
| `unit`   | `1`     | The spacing of the lines a dragged guide lands on, in `rem`. `0` turns it off.           |
| `omit`   | none    | Parts of the editing to leave out: `tracks`, `cells`, `nesting`, `alignment`, `history`. |
| `fitted` | `false` | The grid takes the size of what its cells hold. `size` is not read.                      |

`omit` removes a part's toolbar actions, guides, handles and keys. Give the same array on each render.

A guide stands on every line between two tracks. Dragging one sizes the track before it and writes no other
track anew. The track is written in `rem`, a whole number of units, whatever it was: a column in `fr` that is
dragged becomes one in `rem`. Near a line where a main track (one with no `role`) would be a multiple of half a
share of the others (`SHARE_STEP`), the guide takes that line and the track is written in `fr`. The other `fr`
tracks give way together, so two columns either side of a gutter keep their ratio when the gutter is sized. Where
no `fr` track follows the guide, the track after it changes.

A ruler prints each track's size. Double-click a size, or press Enter on a track, to type a new one: `2fr`,
`20rem` or `320px`; a number alone keeps the track's unit. The `fr` tracks take what is left. Where none is left,
the next main track becomes `1fr`. A fitted grid states no sizes and takes none.

With `fitted`, `renderCell` draws live cells: an `auto` track is as wide as its content, and a press goes to what
the cell holds. The host selects a cell through `useGridEditor().onSelect`. The rulers still select a track.

`GridEditor.Toolbar` takes `gridActions` and `cellActions` to add a caller's own controls.
`GridEditor.Content` takes `renderCell` to draw what a cell holds.

Register the package's strings where the editor is used:

```ts
import { translations } from '@dxos/react-ui-grid-layout/translations';
```

## Export

`gridToTailwind(grid)` returns the classes for the container and for each cell. `gridToHtml(grid)` returns the same
hierarchy as markup. Both write nested grids as nested elements.

The class names are built at run time, so a stylesheet only holds them once the output is written into a source file.
To draw a grid in a running app, use `GridView`.
