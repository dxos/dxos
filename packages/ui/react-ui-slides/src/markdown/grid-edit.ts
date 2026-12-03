//
// Copyright 2026 DXOS.org
//

import {
  type Grid,
  type GridAxis,
  type GridCell,
  type GridPath,
  type GridTrack,
  SHARE_PRECISION,
  evenTracks,
  isGrid,
} from './grid.ts';

/** An edit's result: the grid it leaves, and the cell to select in it. */
export type GridEdit = { grid: Grid; path: GridPath };

/** The tracks a cell covers, zero-based. */
export type GridPlacement = { col: number; row: number; colSpan: number; rowSpan: number };

const emptyCell = (): GridCell => ({ tag: 'cell', attributes: {}, content: '' });

const span = (cell: GridCell, name: 'colSpan' | 'rowSpan'): number => {
  const count = Number(cell.attributes[name]);
  return Number.isInteger(count) && count >= 1 ? count : 1;
};

const isSpanning = (cell: GridCell): boolean => span(cell, 'colSpan') > 1 || span(cell, 'rowSpan') > 1;

/**
 * Where each cell of a grid lands, as CSS places grid items that state only a span: in reading order, each in the
 * first run of free tracks wide enough at or after the one before it.
 */
export const placeCells = (grid: Grid): GridPlacement[] => {
  const cols = grid.cols.length;
  const taken = new Set<string>();
  const free = (row: number, col: number, colSpan: number, rowSpan: number): boolean => {
    for (let r = row; r < row + rowSpan; r++) {
      for (let c = col; c < col + colSpan; c++) {
        if (taken.has(`${r}:${c}`)) {
          return false;
        }
      }
    }
    return true;
  };

  let cursor = 0;
  return grid.cells.map((cell) => {
    const colSpan = Math.min(span(cell, 'colSpan'), cols);
    const rowSpan = span(cell, 'rowSpan');
    for (; ; cursor++) {
      const row = Math.floor(cursor / cols);
      const col = cursor % cols;
      if (col + colSpan <= cols && free(row, col, colSpan, rowSpan)) {
        for (let r = row; r < row + rowSpan; r++) {
          for (let c = col; c < col + colSpan; c++) {
            taken.add(`${r}:${c}`);
          }
        }
        return { col, row, colSpan, rowSpan };
      }
    }
  });
};

/** How many rows a grid has: those it states, or those its cells reach when they need more. */
export const rowCount = (grid: Grid): number =>
  placeCells(grid).reduce((count, { row, rowSpan }) => Math.max(count, row + rowSpan), Math.max(grid.rows.length, 1));

/** The grid a path's last index counts into: the root for a path of one, else the grid nested along the way. */
export const gridAt = (grid: Grid, path: GridPath): Grid | undefined => {
  let current = grid;
  for (const index of path) {
    const content = current.cells[index]?.content;
    if (content === undefined || !isGrid(content)) {
      return undefined;
    }
    current = content;
  }
  return current;
};

export const cellAt = (grid: Grid, path: GridPath): GridCell | undefined =>
  path.length === 0 ? undefined : gridAt(grid, path.slice(0, -1))?.cells[path[path.length - 1]];

/** `grid` with the grid at `path` replaced by what `update` makes of it; unchanged when no grid is there. */
const updateGrid = (grid: Grid, path: GridPath, update: (grid: Grid) => Grid): Grid => {
  if (path.length === 0) {
    return update(grid);
  }
  const [index, ...rest] = path;
  const cell = grid.cells[index];
  if (!cell || !isGrid(cell.content)) {
    return grid;
  }
  const content = updateGrid(cell.content, rest, update);
  return { ...grid, cells: grid.cells.map((other, at) => (at === index ? { ...cell, content } : other)) };
};

const updateCell = (grid: Grid, path: GridPath, update: (cell: GridCell) => GridCell): Grid =>
  updateGrid(grid, path.slice(0, -1), (parent) => ({
    ...parent,
    cells: parent.cells.map((cell, index) => (index === path[path.length - 1] ? update(cell) : cell)),
  }));

/** The cell at `path` holding `content`. */
export const setCellContent = (grid: Grid, path: GridPath, content: string): Grid =>
  updateCell(grid, path, (cell) => ({ ...cell, content }));

/**
 * The cell at `path` with the attribute `name` set to `value`, or without it when `value` is absent. Content written
 * straight into a grid takes a `<Cell>` around it, which is the only place an attribute can be written.
 */
export const setCellAttribute = (grid: Grid, path: GridPath, name: string, value: string | undefined): Grid =>
  updateCell(grid, path, (cell) => ({
    ...cell,
    tag: cell.tag ?? 'cell',
    attributes:
      value === undefined
        ? Object.fromEntries(Object.entries(cell.attributes).filter(([key]) => key !== name))
        : { ...cell.attributes, [name]: value },
  }));

/**
 * The cell at `path` split into `count` even columns or rows, the first keeping what the cell held. A grid's only
 * cell is split by giving the grid itself the tracks; any other cell takes a grid of its own, so the cells beside
 * it keep their sizes.
 */
export const splitCell = (grid: Grid, path: GridPath, axis: GridAxis, count: number): GridEdit => {
  const parentPath = path.slice(0, -1);
  const parent = gridAt(grid, parentPath);
  const cell = cellAt(grid, path);
  if (!parent || !cell || count < 2) {
    return { grid, path };
  }

  const added = Array.from({ length: count - 1 }, emptyCell);
  const single = parent.cells.length === 1 && parent.cols.length === 1 && parent.rows.length <= 1 && !isSpanning(cell);
  if (single) {
    return {
      grid: updateGrid(grid, parentPath, (parent) => ({
        ...parent,
        [axis]: evenTracks(count),
        cells: [cell, ...added],
      })),
      path,
    };
  }

  const nested: Grid = {
    cols: evenTracks(1),
    rows: [],
    [axis]: evenTracks(count),
    attributes: {},
    cells: [{ tag: 'cell', attributes: {}, content: cell.content }, ...added],
  };
  return { grid: updateCell(grid, path, (cell) => ({ ...cell, content: nested })), path: [...path, 0] };
};

/**
 * The grid without the cell at `path`. A grid that was one row or one column gives up the cell's track with it; a
 * nested grid left with one cell is replaced by what that cell holds; the root keeps one empty cell.
 */
export const removeCell = (grid: Grid, path: GridPath): GridEdit => {
  const parentPath = path.slice(0, -1);
  const parent = gridAt(grid, parentPath);
  const index = path[path.length - 1];
  if (!parent || !parent.cells[index]) {
    return { grid, path };
  }

  const placement = placeCells(parent)[index];
  const plain = !parent.cells.some(isSpanning);
  const oneRow = plain && parent.cols.length > 1 && parent.cells.length <= parent.cols.length;
  const oneCol = plain && parent.cols.length === 1 && parent.rows.length === parent.cells.length;
  const cells = parent.cells.filter((_, at) => at !== index);
  const next: Grid = {
    ...parent,
    cols: oneRow ? parent.cols.filter((_, at) => at !== placement.col) : parent.cols,
    rows: oneCol ? parent.rows.filter((_, at) => at !== placement.row) : parent.rows,
    cells,
  };

  if (parentPath.length === 0) {
    const root = cells.length > 0 ? next : { ...next, cols: evenTracks(1), rows: [], cells: [emptyCell()] };
    return { grid: root, path: [Math.min(index, root.cells.length - 1)] };
  }
  if (cells.length <= 1) {
    const [last] = cells;
    const content = last === undefined ? '' : last.content;
    return { grid: updateCell(grid, parentPath, (cell) => ({ ...cell, content })), path: parentPath };
  }
  return {
    grid: updateGrid(grid, parentPath, () => next),
    path: [...parentPath, Math.min(index, cells.length - 1)],
  };
};

/** The path of every cell that holds content of its own, in reading order. */
export const leafPaths = (grid: Grid, path: GridPath = []): GridPath[] =>
  grid.cells.flatMap((cell, index) =>
    isGrid(cell.content) ? leafPaths(cell.content, [...path, index]) : [[...path, index]],
  );

const comparePaths = (a: GridPath, b: GridPath): number => {
  const at = a.findIndex((index, depth) => index !== b[depth]);
  return at < 0 || at >= b.length ? a.length - b.length : a[at] - b[at];
};

/**
 * The grid without the cells at `paths`, each taken out as `removeCell` takes one out; the cell to select is the one
 * left where the first of them stood.
 */
export const removeCells = (grid: Grid, paths: readonly GridPath[]): GridEdit => {
  // Last first, so a cell's going never moves a sibling still to go.
  let pending = [...paths].sort(comparePaths).reverse();
  let edit: GridEdit = { grid, path: pending.at(-1) ?? [] };
  while (pending.length > 0) {
    const [path, ...rest] = pending;
    const parentPath = path.slice(0, -1);
    const parent = gridAt(edit.grid, parentPath);
    pending = rest;
    if (!parent?.cells[path[path.length - 1]]) {
      continue;
    }
    edit = removeCell(edit.grid, path);
    // A nested grid left with one cell folds into the cell around it, which brings that cell's own up a level.
    if (parentPath.length > 0 && parent.cells.length <= 2) {
      pending = rest.map((other) =>
        other.length > parentPath.length && parentPath.every((index, depth) => other[depth] === index)
          ? [...parentPath, ...other.slice(parentPath.length + 1)]
          : other,
      );
    }
  }
  return edit;
};

/** The tracks of an axis, with the rows a grid only implies written out so one of them can be sized. */
export const gridTracks = (grid: Grid, axis: GridAxis): GridTrack[] => {
  if (axis === 'cols') {
    return grid.cols;
  }
  const count = rowCount(grid);
  return [...grid.rows, ...evenTracks(Math.max(count - grid.rows.length, 0))];
};

/**
 * The grid whose tracks the cell at `path` stands in on an axis, and the track it takes there: the nearest grid
 * around the cell that the axis divides, since a grid of one column is itself one cell of the columns outside it.
 * The cell's own grid when nothing around it is divided.
 */
export const trackAt = (grid: Grid, path: GridPath, axis: GridAxis): { path: GridPath; index: number } | undefined => {
  let own: { path: GridPath; index: number } | undefined;
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const parent = path.slice(0, depth);
    const target = gridAt(grid, parent);
    const placement = target && placeCells(target)[path[depth]];
    if (!target || !placement) {
      return undefined;
    }
    const found = { path: parent, index: axis === 'cols' ? placement.col : placement.row };
    if (gridTracks(target, axis).length > 1) {
      return found;
    }
    own ??= found;
  }
  return own;
};

/** Every track of an axis sharing the space evenly, in the grid at `path`. */
export const distributeTracks = (grid: Grid, path: GridPath, axis: GridAxis): Grid =>
  updateGrid(grid, path, (target) => ({ ...target, [axis]: evenTracks(target[axis].length) }));

/** One track of an axis sized as `track`, in the grid at `path`. */
export const setTrack = (grid: Grid, path: GridPath, axis: GridAxis, index: number, track: GridTrack): Grid =>
  updateGrid(grid, path, (target) => {
    const tracks = gridTracks(target, axis);
    return index < tracks.length
      ? { ...target, [axis]: tracks.map((other, at) => (at === index ? track : other)) }
      : target;
  });

/** A run of tracks, both ends included. */
export type GridTrackRun = { from: number; to: number };

/** A line between two tracks of an axis that at least one cell ends on, so that it is seen and can be dragged. */
export type GridBoundary = {
  /** The track the boundary follows. */
  index: number;
  /** The tracks from the boundary before this one, or the grid's edge, to the one after: what a drag of it sizes. */
  tracks: GridTrackRun;
  /** Where cells end on it, as runs of the other axis's tracks; a cell that spans across it leaves a break. */
  extents: GridTrackRun[];
};

/**
 * The boundaries of an axis that are seen. A line every cell spans across divides nothing on screen, so it is no
 * boundary: the tracks either side of it are sized together, as the one cell they look like.
 */
export const trackBoundaries = (grid: Grid, axis: GridAxis): GridBoundary[] => {
  const count = gridTracks(grid, axis).length;
  const edges = new Map<number, Set<number>>();
  for (const placement of placeCells(grid)) {
    const [start, span, crossStart, crossSpan] =
      axis === 'cols'
        ? [placement.col, placement.colSpan, placement.row, placement.rowSpan]
        : [placement.row, placement.rowSpan, placement.col, placement.colSpan];
    // The cell ends on the line before its first track and on the line after its last.
    for (const index of [start - 1, start + span - 1]) {
      if (index < 0 || index >= count - 1) {
        continue;
      }
      const cross = edges.get(index) ?? new Set<number>();
      for (let at = crossStart; at < crossStart + crossSpan; at++) {
        cross.add(at);
      }
      edges.set(index, cross);
    }
  }

  const indexes = [...edges.keys()].sort((a, b) => a - b);
  return indexes.map((index, at) => ({
    index,
    tracks: { from: at === 0 ? 0 : indexes[at - 1] + 1, to: at === indexes.length - 1 ? count - 1 : indexes[at + 1] },
    extents: [...(edges.get(index) ?? [])]
      .sort((a, b) => a - b)
      .reduce<GridTrackRun[]>((runs, cross) => {
        const last = runs[runs.length - 1];
        if (last && last.to === cross - 1) {
          last.to = cross;
        } else {
          runs.push({ from: cross, to: cross });
        }
        return runs;
      }, []),
  }));
};

const RATIO_TOLERANCE = 1e-3;

/** Shares in their lowest whole terms when they stand in a whole ratio (`0.6667fr 1.3333fr` is `1fr 2fr`). */
const simplifyShares = (tracks: GridTrack[]): GridTrack[] => {
  const least = Math.min(...tracks.flatMap((track) => (track.unit === 'fr' ? [track.value] : [])));
  const isWhole = (track: GridTrack) =>
    track.unit !== 'fr' || Math.abs(track.value / least - Math.round(track.value / least)) < RATIO_TOLERANCE;
  return least > 0 && tracks.every(isWhole)
    ? tracks.map((track) => (track.unit === 'fr' ? { unit: 'fr', value: Math.round(track.value / least) } : track))
    : tracks;
};

export type ResizeTracksOptions = {
  /** Put each boundary where it measures to the pixel, rather than round its shares to keep the markup short. */
  exact?: boolean;
};

/**
 * The tracks from `index` on sized as they now measure, in the grid at `path`: one size for each. The shares among
 * them divide what they had between them by those sizes, so the tracks beyond keep theirs; a track that was sized
 * to fit or explicitly takes its measured size, and a share beside it takes up the difference.
 */
export const resizeTracks = (
  grid: Grid,
  path: GridPath,
  axis: GridAxis,
  index: number,
  sizes: readonly number[],
  { exact = false }: ResizeTracksOptions = {},
): Grid =>
  updateGrid(grid, path, (target) => {
    const tracks = gridTracks(target, axis);
    const run = tracks.slice(index, index + sizes.length);
    if (run.length !== sizes.length || !sizes.every((size) => size >= 0)) {
      return target;
    }

    const shares = run.flatMap((track, at) => (track.unit === 'fr' ? [{ at, value: track.value }] : []));
    const share = shares.reduce((sum, { value }) => sum + value, 0);
    const measured = shares.reduce((sum, { at }) => sum + sizes[at], 0);
    if (shares.length > 0 && !(measured > 0)) {
      return target;
    }

    const next = [...tracks];
    const unit = 10 ** (exact ? SHARE_PRECISION : 2);
    let given = 0;
    run.forEach((track, at) => {
      if (track.unit !== 'fr') {
        next[index + at] = { unit: 'px', value: Math.round(sizes[at]) };
        return;
      }
      // The last share takes what is left, so rounding the others never changes what the run adds up to.
      const last = at === shares[shares.length - 1].at;
      const value = Math.round((last ? share - given : (share * sizes[at]) / measured) * unit) / unit;
      given += value;
      next[index + at] = { unit: 'fr', value };
    });
    return { ...target, [axis]: exact ? simplifyShares(next) : next };
  });
