//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import {
  type GridAxis,
  type Placement,
  REM_SIZE,
  SHARE_STEP,
  type TrackSize,
  evenOutTracks,
  lineSnapTargets,
  moveLine,
  placementsOverlap,
  resolveTracks,
  sameTracks,
  setTrackSize,
  shareStops,
  snapTo,
  snapToGrid,
  trackLines,
} from './layout.ts';

/**
 * One row or column of a grid. A share (`fr`) divides what the stated sizes leave; `rem` and `px` are sizes of their
 * own; `auto` is the size of what the track holds, and its `value` is not read.
 */
export const GridTrack = Schema.Struct({
  unit: Schema.Literals(['fr', 'rem', 'px', 'auto']),
  value: Schema.Number.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  /**
   * What the track is for, in the words of whatever uses the grid. The grid reads only whether there is one: a track
   * with a role stands apart from the main run of tracks and keeps a stated size.
   */
  role: Schema.optional(Schema.String),
});
export type GridTrack = Schema.Schema.Type<typeof GridTrack>;

const TrackIndex = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)));
const TrackSpan = Schema.Int.pipe(Schema.check(Schema.isGreaterThan(0)));

/** Where a cell's content stands along an axis of the cell. */
export const GridCellAlign = Schema.Literals(['start', 'center', 'end']);
export type GridCellAlign = Schema.Schema.Type<typeof GridCellAlign>;

const cellFields = {
  id: Schema.String,
  name: Schema.optional(Schema.String),
  col: TrackIndex,
  row: TrackIndex,
  colSpan: TrackSpan,
  rowSpan: TrackSpan,
  /** What the cell is for, in the words of whatever uses the grid; the grid keeps it and never reads it. */
  role: Schema.optional(Schema.String),
  /** Where content stands down the cell, and across it; from the start of each where not stated. */
  align: Schema.optional(GridCellAlign),
  justify: Schema.optional(GridCellAlign),
  /** Classes the cell's element takes as written; only ones the stylesheet already holds have any effect. */
  classNames: Schema.optional(Schema.String),
};

/**
 * A cell of a grid: the rectangle of tracks it covers. With no grid of its own it holds whatever is laid out on it,
 * by `id`; with one it holds that grid's cells and nothing else.
 */
export interface GridCell extends Schema.Schema.Type<Schema.Struct<typeof cellFields>> {
  readonly grid?: Grid | undefined;
}

/** Tracks for each axis, whose boundaries are the grid's guides, and the cells laid on them: the unit that nests. */
export interface Grid {
  readonly cols: readonly GridTrack[];
  readonly rows: readonly GridTrack[];
  readonly cells: readonly GridCell[];
}

export const GridCell: Schema.Codec<GridCell> = Schema.Struct({
  ...cellFields,
  grid: Schema.optional(Schema.suspend((): Schema.Codec<Grid> => Grid)),
});

/** Every cell is placed explicitly, so a track can be left empty (a gutter) and no two cells overlap. */
export const Grid = Schema.Struct({
  cols: Schema.Array(GridTrack),
  rows: Schema.Array(GridTrack),
  cells: Schema.Array(GridCell),
});

/** The same sizes for the same uses, track by track. */
const sameRoledTracks = (a: readonly GridTrack[], b: readonly GridTrack[]): boolean =>
  sameTracks(a, b) && a.every((track, index) => track.role === b[index].role);

const sameCell = (a: GridCell, b: GridCell): boolean =>
  a.id === b.id &&
  a.name === b.name &&
  a.col === b.col &&
  a.row === b.row &&
  a.colSpan === b.colSpan &&
  a.rowSpan === b.rowSpan &&
  a.role === b.role &&
  a.align === b.align &&
  a.justify === b.justify &&
  a.classNames === b.classNames &&
  (a.grid === undefined || b.grid === undefined ? a.grid === b.grid : sameGrid(a.grid, b.grid));

/**
 * Whether two grids say the same: the same tracks, and the same cells in the same order, down every grid in a cell.
 * A grid that went to a store and came back is the same grid, though no longer the same object.
 */
export const sameGrid = (a: Grid, b: Grid): boolean =>
  a === b ||
  (sameRoledTracks(a.cols, b.cols) &&
    sameRoledTracks(a.rows, b.rows) &&
    a.cells.length === b.cells.length &&
    a.cells.every((cell, index) => sameCell(cell, b.cells[index])));

/**
 * A grid and the size it is laid out at, in pixels, which its lines are worked out from; `rem` is how many of those
 * pixels a `rem` is, 16 where it is not said.
 */
export type SizedGrid = Grid & { readonly width: number; readonly height: number; readonly rem?: number };

/** `count` tracks that share the space evenly. */
export const evenGridTracks = (count: number): GridTrack[] =>
  Array.from({ length: count }, () => ({ unit: 'fr', value: 1 }));

const mainTracks = evenGridTracks;

const remOf = (grid: SizedGrid): number => grid.rem ?? REM_SIZE;

const axisLength = (grid: SizedGrid, axis: GridAxis): number => (axis === 'cols' ? grid.width : grid.height);

/** The lines of an axis in pixels: the grid's edge, each guide, and the far edge. */
export const gridLines = (grid: SizedGrid, axis: GridAxis): number[] =>
  trackLines(resolveTracks(grid[axis], axisLength(grid, axis), remOf(grid)));

/** A track of the main grid, which shares the space with the others when their sizes allow. */
const isMain = (track: GridTrack): boolean => track.role === undefined;

/**
 * The main grid's tracks on an axis: where the run of them starts and how many there are, from its first track to
 * its last. A track with a role between two of them, a gutter, is in the run and is counted.
 */
export const gridMainRun = (grid: SizedGrid, axis: GridAxis): { from: number; count: number } => {
  const tracks = grid[axis];
  const from = tracks.findIndex(isMain);
  const end = tracks.findLastIndex(isMain);
  return from < 0 ? { from: tracks.length, count: 0 } : { from, count: end - from + 1 };
};

const start = (cell: Placement, axis: GridAxis): number => (axis === 'cols' ? cell.col : cell.row);

const span = (cell: Placement, axis: GridAxis): number => (axis === 'cols' ? cell.colSpan : cell.rowSpan);

const along = <T extends Placement>(cell: T, axis: GridAxis, from: number, to: number): T =>
  axis === 'cols' ? { ...cell, col: from, colSpan: to - from } : { ...cell, row: from, rowSpan: to - from };

/**
 * The main grid with `count` even tracks on an axis. A track with a role between two of them is a gutter: it is not
 * counted, and it is kept. Tracks are added and taken at the main grid's end, each with a gutter before it like the
 * last the main grid has: a cell across the whole main grid stays across it, a cell wholly in a track that goes is
 * removed, and the tracks after the main grid keep their cells.
 */
export const setGridMainCount = (grid: SizedGrid, axis: GridAxis, count: number): SizedGrid => {
  const tracks = grid[axis];
  const main = tracks.flatMap((track, index) => (isMain(track) ? [index] : []));
  if (count < 1 || count === main.length) {
    return grid;
  }
  const run = gridMainRun(grid, axis);
  const end = run.from + run.count;
  // Fewer tracks end the main grid after the last that stays, so the gutter before each that goes goes with it.
  const kept = count < main.length ? main[count - 1] + 1 : end;
  const gutter = tracks.slice(run.from, end).findLast((track) => !isMain(track));
  const added = Array.from({ length: Math.max(count - main.length, 0) }, () => [
    ...(gutter ? [gutter] : []),
    ...mainTracks(1),
  ]).flat();
  const nextEnd = kept + added.length;
  const cells = grid.cells.flatMap((cell) => {
    const from = start(cell, axis);
    const to = from + span(cell, axis);
    // A cell that starts in a track that goes starts where the main grid now ends, so it keeps what it covers after.
    const nextFrom = from >= end ? from + nextEnd - end : Math.min(from, nextEnd);
    const follows = to > end || (to === end && from <= run.from);
    const nextTo = follows ? to + nextEnd - end : Math.min(to, nextEnd);
    return nextTo > nextFrom ? [along(cell, axis, nextFrom, nextTo)] : [];
  });
  const even = tracks.slice(run.from, kept).flatMap((track) => (isMain(track) ? mainTracks(1) : [track]));
  return { ...grid, [axis]: [...tracks.slice(0, run.from), ...even, ...added, ...tracks.slice(end)], cells };
};

const withTracks = (grid: SizedGrid, axis: GridAxis, tracks: readonly GridTrack[]): SizedGrid =>
  sameTracks(tracks, grid[axis]) ? grid : { ...grid, [axis]: tracks };

/** How near the line it was dragged to a guide must end to have taken it, in pixels. */
const REACH = 0.5;

export type GridSnapOptions = {
  /** How near a line a dragged guide is taken to it, in pixels. */
  snapDistance?: number;
  /** How far apart the lines are that a guide is otherwise put on, in pixels; one `rem` if not said, `0` for none. */
  step?: number;
};

/** The size of each track written out, as a ruler names them: `10rem 1fr 1fr 10rem`. */
export const formatGridTracks = (tracks: readonly GridTrack[]): string =>
  tracks.map(({ unit, value }) => `${value}${unit}`).join(' ');

/**
 * The guide after track `index` dragged to `position`, in pixels. It sizes the track before it and no other (see
 * {@link moveLine}), which is written as a size `step` apart: a column in `fr` that is dragged becomes one in `rem`.
 * Within `snapDistance` of a line that a multiple of `SHARE_STEP` shares gives, a main track takes those shares
 * instead; within it of the middle of the grid, of the mirror of another guide or, in a grid with no share, of the
 * middle of the two tracks it divides, the guide takes that line where the tracks can give it.
 */
export const moveGridGuide = (
  grid: SizedGrid,
  axis: GridAxis,
  index: number,
  position: number,
  { snapDistance = 0, step = remOf(grid) }: GridSnapOptions = {},
): SizedGrid => {
  const tracks = grid[axis];
  if (index < 0 || index >= tracks.length - 1) {
    return grid;
  }
  const [total, rem] = [axisLength(grid, axis), remOf(grid)];
  const options = { rem, share: SHARE_STEP, shareable: isMain };
  const move = (placed: number, grid: number) => moveLine(tracks, total, index, placed, { ...options, grid });
  const [middle, ...lines] = lineSnapTargets(gridLines(grid, axis), index);
  // The middle of two tracks makes them even only where the two trade, which is where no track is a share.
  const shared = tracks.some((track) => track.unit === 'fr');
  const near = shared ? shareStops(tracks, total, index, position, options) : [middle];
  const target = snapTo(position, [...near, ...lines], snapDistance);
  const snapped = target === undefined ? undefined : move(target, 0);
  // A line the tracks cannot give is no line to take: the guide then stops like any other.
  const reached =
    snapped !== undefined &&
    target !== undefined &&
    Math.abs(trackLines(resolveTracks(snapped, total, rem))[index + 1] - target) < REACH;
  return withTracks(grid, axis, reached ? snapped : move(snapToGrid(position, step), step));
};

/**
 * Track `index` of an axis given the size written for it. The shares give way to it; where none is left, the nearest
 * main track takes what is left. Unchanged where the size cannot be had.
 */
export const setGridTrackSize = (grid: SizedGrid, axis: GridAxis, index: number, size: TrackSize): SizedGrid =>
  withTracks(
    grid,
    axis,
    setTrackSize(grid[axis], axisLength(grid, axis), index, size, { rem: remOf(grid), shareable: isMain }),
  );

/**
 * The tracks at `indexes` of an axis made the same size, with what they had between them: sizes `step` apart, or one
 * share each where they are the main tracks that share the space.
 */
export const distributeGridTracks = (
  grid: SizedGrid,
  axis: GridAxis,
  indexes: readonly number[],
  step = remOf(grid),
): SizedGrid =>
  withTracks(
    grid,
    axis,
    evenOutTracks(grid[axis], axisLength(grid, axis), indexes, { grid: step, rem: remOf(grid), shareable: isMain }),
  );

/** Whether a cell may stand at `placement`: inside the grid and over no other cell but the one named by `except`. */
export const gridCellFits = (grid: Grid, placement: Placement, except?: string): boolean =>
  placement.col >= 0 &&
  placement.row >= 0 &&
  placement.colSpan >= 1 &&
  placement.rowSpan >= 1 &&
  placement.col + placement.colSpan <= grid.cols.length &&
  placement.row + placement.rowSpan <= grid.rows.length &&
  grid.cells.every((cell) => cell.id === except || !placementsOverlap(cell, placement));

const nextCellId = (grid: SizedGrid): string => {
  // A cell goes by its name where it has one, so a name is as taken as an id.
  const taken = new Set(grid.cells.flatMap((cell) => [cell.id, ...(cell.name === undefined ? [] : [cell.name])]));
  for (let index = 1; ; index++) {
    const id = `cell-${index}`;
    if (!taken.has(id)) {
      return id;
    }
  }
};

/** A new cell over `placement`, and its id; the grid unchanged, and no id, where a cell may not stand. */
export const addGridCell = (grid: SizedGrid, placement: Placement, name?: string): { grid: SizedGrid; id?: string } => {
  if (!gridCellFits(grid, placement)) {
    return { grid };
  }
  const id = nextCellId(grid);
  const { col, row, colSpan, rowSpan } = placement;
  const named = name === undefined ? '' : toSlug(name);
  const cell: GridCell = { id, ...(named.length > 0 && { name: named }), col, row, colSpan, rowSpan };
  return { grid: { ...grid, cells: [...grid.cells, cell] }, id };
};

/**
 * The grid with a cell over each stretch of the track at `index` of an axis that no cell covers, between the first and
 * last tracks of the main grid across it; a gutter at either end of a stretch is left out. A gutter track gets none.
 */
export const fillGridTrack = (grid: SizedGrid, axis: GridAxis, index: number): SizedGrid => {
  const track = grid[axis][index];
  if (!track || !isMain(track)) {
    return grid;
  }
  const across: GridAxis = axis === 'cols' ? 'rows' : 'cols';
  const tracks = grid[across];
  const run = gridMainRun(grid, across);
  const end = run.from + run.count;
  const inside = (cell: Placement, at: number, on: GridAxis) =>
    start(cell, on) <= at && at < start(cell, on) + span(cell, on);
  const free = (at: number) => !grid.cells.some((cell) => inside(cell, index, axis) && inside(cell, at, across));
  let next = grid;
  let from: number | undefined;
  for (let at = run.from; at <= end; at++) {
    if (at < end && free(at)) {
      from ??= at;
      continue;
    }
    if (from !== undefined) {
      let [first, last] = [from, at];
      while (first < last && !isMain(tracks[first])) {
        first++;
      }
      while (last > first && !isMain(tracks[last - 1])) {
        last--;
      }
      if (last > first) {
        const placement =
          axis === 'rows'
            ? { row: index, rowSpan: 1, col: first, colSpan: last - first }
            : { col: index, colSpan: 1, row: first, rowSpan: last - first };
        next = addGridCell(next, placement).grid;
      }
      from = undefined;
    }
  }
  return next;
};

/** The cell `id` moved or resized to `placement`; unchanged where it may not stand. */
export const placeGridCell = (grid: SizedGrid, id: string, placement: Placement): SizedGrid => {
  const cell = grid.cells.find((cell) => cell.id === id);
  const same =
    cell !== undefined &&
    cell.col === placement.col &&
    cell.row === placement.row &&
    cell.colSpan === placement.colSpan &&
    cell.rowSpan === placement.rowSpan;
  if (!cell || same || !gridCellFits(grid, placement, id)) {
    return grid;
  }
  const { col, row, colSpan, rowSpan } = placement;
  return {
    ...grid,
    cells: grid.cells.map((other) => (other.id === id ? { ...other, col, row, colSpan, rowSpan } : other)),
  };
};

export const removeGridCells = (grid: SizedGrid, ids: readonly string[]): SizedGrid => {
  const cells = grid.cells.filter((cell) => !ids.includes(cell.id));
  return cells.length === grid.cells.length ? grid : { ...grid, cells };
};

/** What a cell is filled by: its name where it has one, else its id. */
export const gridCellKey = (cell: Pick<GridCell, 'id' | 'name'>): string => cell.name ?? cell.id;

/** Text as an id a marker can carry, such as a cell's or a page's name: lower case, words joined by hyphens. */
export const toSlug = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * The cell `id` named `text`, as a name may be written; unnamed for no text, and unchanged where the name is
 * another cell's name or id, which that cell goes by once it has no name.
 */
export const renameGridCell = (grid: SizedGrid, id: string, text: string): SizedGrid => {
  const name = toSlug(text);
  const taken = grid.cells.some((cell) => cell.id !== id && (cell.id === name || cell.name === name));
  return taken ? grid : setGridCellProperties(grid, [id], { name: name.length > 0 ? name : undefined });
};

export type GridCellProperties = Partial<Pick<GridCell, 'name' | 'role' | 'align' | 'justify' | 'classNames'>>;

/** The cells named by `ids` with `properties` set; a property given as `undefined` is taken off the cell. */
export const setGridCellProperties = (
  grid: SizedGrid,
  ids: readonly string[],
  properties: { [Key in keyof GridCellProperties]: GridCellProperties[Key] | undefined },
): SizedGrid => {
  const keys = GRID_CELL_PROPERTIES.filter((key) => key in properties);
  const changes = (cell: GridCell) => keys.some((key) => cell[key] !== properties[key]);
  if (!grid.cells.some((cell) => ids.includes(cell.id) && changes(cell))) {
    return grid;
  }
  return {
    ...grid,
    cells: grid.cells.map((cell) => {
      if (!ids.includes(cell.id)) {
        return cell;
      }
      const { name, role, align, justify, classNames, ...placed } = cell;
      const next = { name, role, align, justify, classNames, ...properties };
      return {
        ...placed,
        ...(next.name !== undefined && { name: next.name }),
        ...(next.role !== undefined && { role: next.role }),
        ...(next.align !== undefined && { align: next.align }),
        ...(next.justify !== undefined && { justify: next.justify }),
        ...(next.classNames !== undefined && { classNames: next.classNames }),
      };
    }),
  };
};

const GRID_CELL_PROPERTIES = ['name', 'role', 'align', 'justify', 'classNames'] as const;

/** A grid's cells that can stand: one that leaves the tracks, lies over an earlier cell or repeats an id is dropped. */
const standingCells = (grid: Grid): GridCell[] =>
  grid.cells.reduce<GridCell[]>(
    (cells, cell) =>
      cells.some((other) => other.id === cell.id) || !gridCellFits({ ...grid, cells }, cell) ? cells : [...cells, cell],
    [],
  );

const idsOf = (grid: Grid): string[] => grid.cells.flatMap((cell) => [cell.id, ...(cell.grid ? idsOf(cell.grid) : [])]);

type SeenKeys = { ids: Set<string>; names: Set<string>; all: ReadonlySet<string> };

/**
 * A grid as it can be drawn, with every key of the tree its own. `seen` holds the ids and names met so far, in the
 * order the tree is read, so of two cells that go by one key the earlier keeps it.
 */
const normalizeCells = <T extends Grid>(grid: T, seen: SeenKeys): T => {
  // A cell that repeats an id met earlier in the tree goes first, so it keeps no later cell off its tracks.
  const standing = standingCells({ ...grid, cells: grid.cells.filter((cell) => !seen.ids.has(cell.id)) });
  standing.forEach((cell) => seen.ids.add(cell.id));
  const kept = standing.map((cell) => {
    const { name, grid: inner, ...placed } = cell;
    const named = name !== undefined && !seen.names.has(name) && !(seen.all.has(name) && name !== cell.id);
    if (named) {
      seen.names.add(name);
    }
    // A grid with no tracks divides nothing, so its cell is a region.
    const nested = inner && inner.cols.length > 0 && inner.rows.length > 0 ? normalizeCells(inner, seen) : undefined;
    const same = (name === undefined || named) && nested === inner;
    return same ? cell : { ...placed, ...(named && { name }), ...(nested && { grid: nested }) };
  });
  const same = kept.length === grid.cells.length && kept.every((cell, index) => cell === grid.cells[index]);
  return same ? grid : { ...grid, cells: kept };
};

/** The grid with `track` put in at `index` of an axis: a cell from there on moves along, and one across it grows. */
export const insertGridTrack = <T extends Grid>(grid: T, axis: GridAxis, index: number, track: GridTrack): Grid & T => {
  const tracks = grid[axis];
  const at = Math.min(Math.max(index, 0), tracks.length);
  return {
    ...grid,
    [axis]: [...tracks.slice(0, at), track, ...tracks.slice(at)],
    cells: grid.cells.map((cell) => {
      const from = start(cell, axis);
      const to = from + span(cell, axis);
      return along(cell, axis, from >= at ? from + 1 : from, to > at ? to + 1 : to);
    }),
  };
};

/** The grid without the track at `index` of an axis: a cell wholly in it is removed, and one reaching into it loses it. */
export const removeGridTrack = <T extends Grid>(grid: T, axis: GridAxis, index: number): Grid & T => {
  const tracks = grid[axis];
  if (index < 0 || index >= tracks.length) {
    return grid;
  }
  return {
    ...grid,
    [axis]: tracks.filter((_, at) => at !== index),
    cells: grid.cells.flatMap((cell) => {
      const from = start(cell, axis);
      const to = from + span(cell, axis);
      const [nextFrom, nextTo] = [from > index ? from - 1 : from, to > index ? to - 1 : to];
      return nextTo > nextFrom ? [along(cell, axis, nextFrom, nextTo)] : [];
    }),
  };
};

/**
 * The grid with the track at `from` of an axis moved to `to`, the tracks between moving along by one. A cell goes with
 * the tracks it covers, and covers whatever then lies between them; unchanged where a cell would then lie over another.
 */
export const moveGridTrack = <T extends Grid>(grid: T, axis: GridAxis, from: number, to: number): Grid & T => {
  const tracks = grid[axis];
  if (from === to || from < 0 || to < 0 || from >= tracks.length || to >= tracks.length) {
    return grid;
  }
  // Where the track at `index` ends up.
  const place = (index: number): number =>
    index === from
      ? to
      : from < to
        ? index > from && index <= to
          ? index - 1
          : index
        : index >= to && index < from
          ? index + 1
          : index;
  const moved = tracks.filter((_, index) => index !== from);
  moved.splice(to, 0, tracks[from]);
  const cells = grid.cells.map((cell) => {
    const first = start(cell, axis);
    const placed = Array.from({ length: span(cell, axis) }, (_, offset) => place(first + offset));
    const [nextFrom, nextTo] = [Math.min(...placed), Math.max(...placed) + 1];
    return nextFrom === first && nextTo === first + span(cell, axis) ? cell : along(cell, axis, nextFrom, nextTo);
  });
  const next = { ...grid, [axis]: moved, cells };
  return standingCells(next).length === cells.length ? next : grid;
};

/**
 * A grid read from data that may not be one: `undefined` where it does not decode or has no tracks; a cell that
 * leaves the tracks, lies over an earlier cell or repeats an id of the tree is dropped, so what is drawn never
 * overlaps, and a name another cell of the tree goes by is taken off, so content keyed by a name has one cell to go to.
 */
export const normalizeGrid = <T extends Grid>(value: T): T | undefined =>
  value.cols.length === 0 || value.rows.length === 0
    ? undefined
    : normalizeCells(value, { ids: new Set(), names: new Set(), all: new Set(idsOf(value)) });
