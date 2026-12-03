//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import {
  type CellRole,
  type Grid,
  type GridAxis,
  type GridCell,
  type GridPlacement,
  type GridTrack,
} from '../../markdown/index.ts';
import {
  MIN_TRACK_SIZE,
  REM_SIZE,
  evenOutTracks,
  lineSnapTargets,
  moveLine,
  placementsOverlap,
  resolveTracks,
  sameTracks,
  snapTo,
  snapToGrid,
  trackLines,
} from './layout.ts';

/** What a track is for when it is not one of the main grid's: the page's margins, and the rows above and below. */
export const TemplateTrackRole = Schema.Literals(['header', 'footer', 'gutter']);
export type TemplateTrackRole = Schema.Schema.Type<typeof TemplateTrackRole>;

/**
 * One row or column of the page. A share (`fr`) divides what the stated sizes leave; `rem` is a size of its own, 16
 * pixels of the page's canvas. No track is sized to fit, since a template's cells hold nothing to measure.
 */
export const TemplateTrack = Schema.Struct({
  unit: Schema.Literals(['fr', 'rem']),
  value: Schema.Number.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
  /** Absent for a track of the main grid. */
  role: Schema.optional(TemplateTrackRole),
});
export type TemplateTrack = Schema.Schema.Type<typeof TemplateTrack>;

const TrackIndex = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0)));
const TrackSpan = Schema.Int.pipe(Schema.check(Schema.isGreaterThan(0)));

/** A region of the page: the rectangle of tracks it covers. It holds no content; a slide fills it by `id`. */
export const TemplateCell = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.String),
  col: TrackIndex,
  row: TrackIndex,
  colSpan: TrackSpan,
  rowSpan: TrackSpan,
});
export type TemplateCell = Schema.Schema.Type<typeof TemplateCell>;

/**
 * A page layout: one list of tracks for each axis, whose boundaries are the page's guides, and the cells laid on
 * them. Flat, with every cell placed explicitly, so a track can be left empty (a gutter) and no two cells overlap.
 */
export const Template = Schema.Struct({
  /** The size of the page's canvas, in pixels. */
  width: Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0))),
  height: Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0))),
  cols: Schema.Array(TemplateTrack),
  rows: Schema.Array(TemplateTrack),
  cells: Schema.Array(TemplateCell),
});
export type Template = Schema.Schema.Type<typeof Template>;

export type TemplateOptions = {
  width?: number;
  height?: number;
  /** How many columns and rows the main grid has. */
  cols?: number;
  rows?: number;
  /** The width of the margin each side, and the heights of the header and footer rows, in `rem`; `0` leaves one out. */
  gutter?: number;
  header?: number;
  footer?: number;
};

const mainTracks = (count: number): TemplateTrack[] => Array.from({ length: count }, () => ({ unit: 'fr', value: 1 }));

const edgeTrack = (role: TemplateTrackRole, size: number): TemplateTrack[] =>
  size > 0 ? [{ unit: 'rem', value: size, role }] : [];

/** A page with a gutter each side of an even main grid, a header row above it and a footer row below; no cells. */
export const makeTemplate = ({
  width = 2560,
  height = 1440,
  cols = 3,
  rows = 2,
  gutter = 10,
  header = 15,
  footer = 8,
}: TemplateOptions = {}): Template => ({
  width,
  height,
  cols: [...edgeTrack('gutter', gutter), ...mainTracks(Math.max(cols, 1)), ...edgeTrack('gutter', gutter)],
  rows: [...edgeTrack('header', header), ...mainTracks(Math.max(rows, 1)), ...edgeTrack('footer', footer)],
  cells: [],
});

const axisLength = (template: Template, axis: GridAxis): number => (axis === 'cols' ? template.width : template.height);

/** The lines of an axis in canvas pixels: the page's edge, each guide, and the far edge. */
export const templateLines = (template: Template, axis: GridAxis): number[] =>
  trackLines(resolveTracks(template[axis], axisLength(template, axis)));

/** The main grid's tracks on an axis: where the run of them starts and how many there are. */
export const mainRun = (template: Template, axis: GridAxis): { from: number; count: number } => {
  const tracks = template[axis];
  const from = tracks.findIndex((track) => track.role === undefined);
  const end = tracks.findLastIndex((track) => track.role === undefined);
  return from < 0 ? { from: tracks.length, count: 0 } : { from, count: end - from + 1 };
};

const start = (cell: GridPlacement, axis: GridAxis): number => (axis === 'cols' ? cell.col : cell.row);

const span = (cell: GridPlacement, axis: GridAxis): number => (axis === 'cols' ? cell.colSpan : cell.rowSpan);

const along = <T extends GridPlacement>(cell: T, axis: GridAxis, from: number, to: number): T =>
  axis === 'cols' ? { ...cell, col: from, colSpan: to - from } : { ...cell, row: from, rowSpan: to - from };

/**
 * The main grid with `count` even tracks on an axis. Tracks are added and taken at its end: a cell across the whole
 * main grid stays across it, a cell wholly in a track that goes is removed, and the tracks after the main grid keep
 * their cells.
 */
export const setMainCount = (template: Template, axis: GridAxis, count: number): Template => {
  const run = mainRun(template, axis);
  if (count < 1 || count === run.count) {
    return template;
  }
  const end = run.from + run.count;
  const nextEnd = run.from + count;
  const tracks = template[axis];
  const cells = template.cells.flatMap((cell) => {
    const from = start(cell, axis);
    const to = from + span(cell, axis);
    const nextFrom = from >= end ? from + nextEnd - end : from;
    const follows = to > end || (to === end && from <= run.from);
    const nextTo = follows ? to + nextEnd - end : Math.min(to, nextEnd);
    return nextTo > nextFrom ? [along(cell, axis, nextFrom, nextTo)] : [];
  });
  return {
    ...template,
    [axis]: [...tracks.slice(0, run.from), ...mainTracks(count), ...tracks.slice(end)],
    cells,
  };
};

/** A track of the main grid, which shares the space with the others when their sizes allow. */
const isMain = (track: TemplateTrack): boolean => track.role === undefined;

const withTracks = (template: Template, axis: GridAxis, tracks: readonly TemplateTrack[]): Template =>
  sameTracks(tracks, template[axis]) ? template : { ...template, [axis]: tracks };

export type TemplateSnapOptions = {
  /** How near a line a dragged guide is taken to it, in canvas pixels. */
  snapDistance?: number;
  /** How far apart the lines of the grid are that a guide is otherwise put on, in canvas pixels; `0` for none. */
  grid?: number;
};

/** The size of each track written out, as a ruler names them: `10rem 1fr 1fr 10rem`. */
export const formatTemplateTracks = (tracks: readonly TemplateTrack[]): string =>
  tracks.map(({ unit, value }) => `${value}${unit}`).join(' ');

/**
 * The guide after track `index` dragged to `position`, in canvas pixels. Within `snapDistance` of the middle of the
 * two tracks it divides, of the middle of the page, of the mirror of another guide or, between two shares, of a third
 * of them, it takes that line; anywhere else it takes the nearest line of the grid. Main tracks stay shares while
 * their sizes are whole shares of each other, and are otherwise written in `rem`.
 */
export const moveGuide = (
  template: Template,
  axis: GridAxis,
  index: number,
  position: number,
  { snapDistance = 0, grid = REM_SIZE }: TemplateSnapOptions = {},
): Template => {
  const tracks = template[axis];
  if (index < 0 || index >= tracks.length - 1) {
    return template;
  }
  const lines = templateLines(template, axis);
  const [least, most] = [lines[index] + MIN_TRACK_SIZE, lines[index + 2] - MIN_TRACK_SIZE];
  const thirds = tracks[index].unit === 'fr' && tracks[index + 1].unit === 'fr';
  const targets = lineSnapTargets(lines, index, thirds).filter((target) => target >= least && target <= most);
  const placed = snapTo(position, targets, snapDistance) ?? snapToGrid(position, grid);
  return withTracks(
    template,
    axis,
    moveLine(tracks, axisLength(template, axis), index, placed, { grid, shareable: isMain }),
  );
};

/** The tracks at `indexes` of an axis made the same size, sharing what they had between them. */
export const distributeTemplateTracks = (
  template: Template,
  axis: GridAxis,
  indexes: readonly number[],
  grid = REM_SIZE,
): Template =>
  withTracks(
    template,
    axis,
    evenOutTracks(template[axis], axisLength(template, axis), indexes, { grid, shareable: isMain }),
  );

/** Whether a cell may stand at `placement`: inside the page and over no other cell but the one named by `except`. */
export const cellFits = (template: Template, placement: GridPlacement, except?: string): boolean =>
  placement.col >= 0 &&
  placement.row >= 0 &&
  placement.colSpan >= 1 &&
  placement.rowSpan >= 1 &&
  placement.col + placement.colSpan <= template.cols.length &&
  placement.row + placement.rowSpan <= template.rows.length &&
  template.cells.every((cell) => cell.id === except || !placementsOverlap(cell, placement));

const nextCellId = (template: Template): string => {
  const taken = new Set(template.cells.map((cell) => cell.id));
  for (let index = 1; ; index++) {
    const id = `cell-${index}`;
    if (!taken.has(id)) {
      return id;
    }
  }
};

/** A new cell over `placement`, and its id; the template unchanged, and no id, where a cell may not stand. */
export const addTemplateCell = (
  template: Template,
  placement: GridPlacement,
  name?: string,
): { template: Template; id?: string } => {
  if (!cellFits(template, placement)) {
    return { template };
  }
  const id = nextCellId(template);
  const { col, row, colSpan, rowSpan } = placement;
  const cell: TemplateCell = { id, ...(name !== undefined && { name }), col, row, colSpan, rowSpan };
  return { template: { ...template, cells: [...template.cells, cell] }, id };
};

/** The cell `id` moved or resized to `placement`; unchanged where it may not stand. */
export const placeTemplateCell = (template: Template, id: string, placement: GridPlacement): Template => {
  const cell = template.cells.find((cell) => cell.id === id);
  const same =
    cell !== undefined &&
    cell.col === placement.col &&
    cell.row === placement.row &&
    cell.colSpan === placement.colSpan &&
    cell.rowSpan === placement.rowSpan;
  if (!cell || same || !cellFits(template, placement, id)) {
    return template;
  }
  const { col, row, colSpan, rowSpan } = placement;
  return {
    ...template,
    cells: template.cells.map((other) => (other.id === id ? { ...other, col, row, colSpan, rowSpan } : other)),
  };
};

export const removeTemplateCells = (template: Template, ids: readonly string[]): Template => {
  const cells = template.cells.filter((cell) => !ids.includes(cell.id));
  return cells.length === template.cells.length ? template : { ...template, cells };
};

/** What a cell is for, from the rows it stands in: a header or a footer when it is wholly in one, else the body. */
export const templateCellRole = (template: Template, cell: GridPlacement): CellRole => {
  const rows = template.rows.slice(cell.row, cell.row + cell.rowSpan);
  if (rows.length > 0 && rows.every((row) => row.role === 'header')) {
    return 'header';
  }
  return rows.length > 0 && rows.every((row) => row.role === 'footer') ? 'footer' : 'body';
};

/** A slide's grid has no `rem`, so a stated size is written in the canvas pixels it comes to. */
const gridTrack = ({ unit, value }: TemplateTrack): GridTrack =>
  unit === 'fr' ? { unit, value } : { unit: 'px', value: Math.round(value * REM_SIZE) };

/**
 * The template as the `<Grid>` a slide is written with: the same tracks, and its cells in reading order with their
 * spans. A grid places its cells one after another, so each track no cell covers takes an empty cell to hold it open.
 */
export const templateToGrid = (template: Template): Grid => {
  const covered = new Set(
    template.cells.flatMap((cell) =>
      Array.from({ length: cell.colSpan * cell.rowSpan }, (_, index) => {
        const [col, row] = [cell.col + (index % cell.colSpan), cell.row + Math.floor(index / cell.colSpan)];
        return `${row}:${col}`;
      }),
    ),
  );
  const fillers: GridPlacement[] = template.rows.flatMap((_, row) =>
    template.cols.flatMap((_, col) => (covered.has(`${row}:${col}`) ? [] : [{ col, row, colSpan: 1, rowSpan: 1 }])),
  );
  const regions = template.cells.map((cell) => {
    const role = templateCellRole(template, cell);
    const attributes: Record<string, string> = {
      ...(cell.colSpan > 1 && { colSpan: String(cell.colSpan) }),
      ...(cell.rowSpan > 1 && { rowSpan: String(cell.rowSpan) }),
      ...(role !== 'body' && { role }),
    };
    const content: GridCell = { tag: 'cell', attributes, content: '' };
    return { placement: cell, content };
  });
  const empty = fillers.map((placement) => {
    const content: GridCell = { tag: 'cell', attributes: {}, content: '' };
    return { placement, content };
  });
  return {
    cols: template.cols.map(gridTrack),
    rows: template.rows.map(gridTrack),
    attributes: {},
    cells: [...regions, ...empty]
      .sort((a, b) => a.placement.row - b.placement.row || a.placement.col - b.placement.col)
      .map(({ content }) => content),
  };
};
