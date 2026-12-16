//
// Copyright 2026 DXOS.org
//

import { type Grid, type GridCell, type SizedGrid, evenGridTracks, gridLines } from './grid.ts';
import { type LayoutRect, type Placement, placementRect } from './layout.ts';

/** The ids of the cells that lead from the outermost grid down to a grid; none for the outermost. */
export type GridPath = readonly string[];

export const sameGridPath = (a: GridPath, b: GridPath): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

/** The grid a cell is given when it is first divided: two even columns of one row, with no cells. */
export const DEFAULT_NESTED_GRID: Grid = { cols: evenGridTracks(2), rows: evenGridTracks(1), cells: [] };

const cellRect = (grid: SizedGrid, placement: Placement): LayoutRect =>
  placementRect(gridLines(grid, 'cols'), gridLines(grid, 'rows'), placement);

const sized = (grid: Grid, { width, height }: LayoutRect, rem: number | undefined): SizedGrid => ({
  cols: grid.cols,
  rows: grid.rows,
  cells: grid.cells,
  width,
  height,
  ...(rem !== undefined && { rem }),
});

/**
 * The grid at `path` at the size of the cell that holds it, so whatever lays out, draws or edits a grid does
 * the same for a grid inside one. `undefined` where the path leads to no grid.
 */
export const gridAt = (grid: SizedGrid, path: GridPath): SizedGrid | undefined =>
  path.reduce<SizedGrid | undefined>((level, id) => {
    const cell = level?.cells.find((cell) => cell.id === id);
    return level && cell?.grid ? sized(cell.grid, cellRect(level, cell), level.rem) : undefined;
  }, grid);

/** Where the grid at `path` stands in the outermost grid; `undefined` where the path leads to no grid. */
export const gridRectAt = (grid: SizedGrid, path: GridPath): LayoutRect | undefined => {
  const origin: LayoutRect = { left: 0, top: 0, width: grid.width, height: grid.height };
  return path.reduce<{ level: SizedGrid; rect: LayoutRect } | undefined>(
    (at, id) => {
      const cell = at?.level.cells.find((cell) => cell.id === id);
      if (!at || !cell?.grid) {
        return undefined;
      }
      const inner = cellRect(at.level, cell);
      const rect = { ...inner, left: at.rect.left + inner.left, top: at.rect.top + inner.top };
      return { level: sized(cell.grid, inner, at.level.rem), rect };
    },
    { level: grid, rect: origin },
  )?.rect;
};

/** Where `placement` in the grid at `path` stands in the outermost grid. */
export const gridPlacementRect = (grid: SizedGrid, path: GridPath, placement: Placement): LayoutRect | undefined => {
  const level = gridAt(grid, path);
  const origin = gridRectAt(grid, path);
  if (!level || !origin) {
    return undefined;
  }
  const rect = cellRect(level, placement);
  return { ...rect, left: origin.left + rect.left, top: origin.top + rect.top };
};

const withGrid = <T extends Grid>(holder: T, path: GridPath, grid: Grid): T => {
  const [id, ...rest] = path;
  if (id === undefined) {
    return { ...holder, cols: grid.cols, rows: grid.rows, cells: grid.cells };
  }
  return {
    ...holder,
    cells: holder.cells.map((cell) =>
      cell.id === id && cell.grid ? { ...cell, grid: withGrid(cell.grid, rest, grid) } : cell,
    ),
  };
};

/** The grid with the grid at `path` replaced by `inner`; unchanged where the path leads to no grid. */
export const setGridAt = (grid: SizedGrid, path: GridPath, inner: Grid): SizedGrid =>
  gridAt(grid, path) ? withGrid(grid, path, inner) : grid;

/** The cell `id` of the grid given a grid of its own, so it holds cells in place of content; unchanged if it has one. */
export const nestGridCell = <T extends Grid>(grid: T, id: string, inner: Grid = DEFAULT_NESTED_GRID): Grid & T => {
  const cell = grid.cells.find((cell) => cell.id === id);
  if (!cell || cell.grid) {
    return grid;
  }
  return { ...grid, cells: grid.cells.map((other) => (other === cell ? { ...other, grid: inner } : other)) };
};

/** The cell `id` of the grid with its grid, and every cell in it, taken away: it holds content again. */
export const unnestGridCell = (grid: SizedGrid, id: string): SizedGrid => {
  const cell = grid.cells.find((cell) => cell.id === id);
  if (!cell?.grid) {
    return grid;
  }
  const { grid: _, ...leaf } = cell;
  return { ...grid, cells: grid.cells.map((other) => (other === cell ? leaf : other)) };
};

const inReadingOrder = (cells: readonly GridCell[]): GridCell[] =>
  cells.toSorted((a, b) => a.row - b.row || a.col - b.col);

/** A grid of the tree, at the size it is drawn at. */
export type GridEntry = { path: GridPath; level: SizedGrid };

/** Every grid of the tree, the outermost first and then each cell's, in reading order. */
export const gridsOf = (grid: SizedGrid, path: GridPath = []): GridEntry[] => [
  { path, level: grid },
  ...inReadingOrder(grid.cells).flatMap((cell) => {
    const level = gridAt(grid, [cell.id]);
    return level ? gridsOf(level, [...path, cell.id]) : [];
  }),
];

/** Every cell of the tree with the grid it stands in, regions and the cells that hold grids alike. */
export const gridCells = (grid: SizedGrid): { cell: GridCell; path: GridPath }[] =>
  gridsOf(grid).flatMap(({ path, level }) => level.cells.map((cell) => ({ cell, path })));

/** A cell that cannot be told from another across the tree, which content is keyed by. */
export type GridIssue = { path: GridPath; id: string; message: string };

/** What is wrong with a grid that is still drawn: a cell whose id or name another cell of the tree goes by. */
export const gridIssues = (grid: SizedGrid): GridIssue[] => {
  const seen = new Set<string>();
  return gridCells(grid).flatMap(({ cell, path }) => {
    const keys = [cell.id, ...(cell.name !== undefined ? [cell.name] : [])];
    const taken = keys.filter((key) => seen.has(key));
    keys.forEach((key) => seen.add(key));
    return taken.map((key) => ({ path, id: cell.id, message: `Another cell is already "${key}".` }));
  });
};

/** Every id and name in the tree but those of the cells standing in the grid at `path`. */
export const gridKeysOutside = (grid: SizedGrid, path: GridPath): Set<string> =>
  new Set(
    gridCells(grid)
      .filter((entry) => !sameGridPath(entry.path, path))
      .flatMap(({ cell }) => [cell.id, ...(cell.name !== undefined ? [cell.name] : [])]),
  );

/**
 * The grid's cells told apart from the keys in `taken`, which cells elsewhere in the tree go by: a cell whose id is
 * taken gets a free one, and a name that is taken is taken off. `renamed` maps each id that changed.
 */
export const uniqueGridKeys = (
  grid: SizedGrid,
  taken: ReadonlySet<string>,
): { grid: SizedGrid; renamed: ReadonlyMap<string, string> } => {
  const used = new Set([...taken, ...grid.cells.flatMap((cell) => [cell.id, cell.name ?? cell.id])]);
  const renamed = new Map<string, string>();
  const free = (): string => {
    for (let index = 1; ; index++) {
      const id = `cell-${index}`;
      if (!used.has(id)) {
        used.add(id);
        return id;
      }
    }
  };
  const cells = grid.cells.map((cell) => {
    const { name, ...unnamed } = cell;
    const kept = name !== undefined && taken.has(name) ? unnamed : cell;
    if (!taken.has(cell.id)) {
      return kept;
    }
    const id = free();
    renamed.set(cell.id, id);
    return { ...kept, id };
  });
  const same = cells.every((cell, index) => cell === grid.cells[index]);
  return { grid: same ? grid : { ...grid, cells }, renamed };
};
