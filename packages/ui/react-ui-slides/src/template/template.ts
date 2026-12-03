//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import {
  MIN_TRACK_SIZE,
  type Placement,
  REM_SIZE,
  type TemplateAxis,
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

/** What a cell's content is, which decides the size of its text: the page's body, or a line above or below it. */
export const TemplateCellRole = Schema.Literals(['body', 'header', 'footer']);
export type TemplateCellRole = Schema.Schema.Type<typeof TemplateCellRole>;

/** Where a cell's content stands along an axis of the cell. */
export const TemplateCellAlign = Schema.Literals(['start', 'center', 'end']);
export type TemplateCellAlign = Schema.Schema.Type<typeof TemplateCellAlign>;

/**
 * A region of the page: the rectangle of tracks it covers. It holds no content; whatever is laid out on the template
 * fills it by `id`.
 */
export const TemplateCell = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.String),
  col: TrackIndex,
  row: TrackIndex,
  colSpan: TrackSpan,
  rowSpan: TrackSpan,
  /** Stated only where it differs from the rows the cell stands in. */
  role: Schema.optional(TemplateCellRole),
  /** Where content stands down the cell, and across it; from the start of each where not stated. */
  align: Schema.optional(TemplateCellAlign),
  justify: Schema.optional(TemplateCellAlign),
  /** Classes the cell's element takes as written; only ones the stylesheet already holds have any effect. */
  classNames: Schema.optional(Schema.String),
});
export type TemplateCell = Schema.Schema.Type<typeof TemplateCell>;

/**
 * A page layout: one list of tracks for each axis, whose boundaries are the page's guides, and the cells laid on
 * them. Flat, with every cell placed explicitly, so a track can be left empty (a gutter) and no two cells overlap.
 */
export const Template = Schema.Struct({
  name: Schema.optional(Schema.String),
  /** The size of the page's canvas, in pixels. */
  width: Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0))),
  height: Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0))),
  cols: Schema.Array(TemplateTrack),
  rows: Schema.Array(TemplateTrack),
  cells: Schema.Array(TemplateCell),
});
export type Template = Schema.Schema.Type<typeof Template>;

/** The size of a page when none is stated: a slide's canvas, 16:9. */
export const DEFAULT_TEMPLATE_SIZE = { width: 2560, height: 1440 } as const;

export type TemplateOptions = {
  name?: string;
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
  name,
  width = DEFAULT_TEMPLATE_SIZE.width,
  height = DEFAULT_TEMPLATE_SIZE.height,
  cols = 3,
  rows = 2,
  gutter = DEFAULT_TEMPLATE_EDGES.left,
  header = DEFAULT_TEMPLATE_EDGES.header,
  footer = DEFAULT_TEMPLATE_EDGES.footer,
}: TemplateOptions = {}): Template => ({
  ...(name !== undefined && { name }),
  width,
  height,
  cols: [...edgeTrack('gutter', gutter), ...mainTracks(Math.max(cols, 1)), ...edgeTrack('gutter', gutter)],
  rows: [...edgeTrack('header', header), ...mainTracks(Math.max(rows, 1)), ...edgeTrack('footer', footer)],
  cells: [],
});

const axisLength = (template: Template, axis: TemplateAxis): number =>
  axis === 'cols' ? template.width : template.height;

/** The lines of an axis in canvas pixels: the page's edge, each guide, and the far edge. */
export const templateLines = (template: Template, axis: TemplateAxis): number[] =>
  trackLines(resolveTracks(template[axis], axisLength(template, axis)));

/** The main grid's tracks on an axis: where the run of them starts and how many there are. */
export const mainRun = (template: Template, axis: TemplateAxis): { from: number; count: number } => {
  const tracks = template[axis];
  const from = tracks.findIndex((track) => track.role === undefined);
  const end = tracks.findLastIndex((track) => track.role === undefined);
  return from < 0 ? { from: tracks.length, count: 0 } : { from, count: end - from + 1 };
};

const start = (cell: Placement, axis: TemplateAxis): number => (axis === 'cols' ? cell.col : cell.row);

const span = (cell: Placement, axis: TemplateAxis): number => (axis === 'cols' ? cell.colSpan : cell.rowSpan);

const along = <T extends Placement>(cell: T, axis: TemplateAxis, from: number, to: number): T =>
  axis === 'cols' ? { ...cell, col: from, colSpan: to - from } : { ...cell, row: from, rowSpan: to - from };

/**
 * The main grid with `count` even tracks on an axis. Tracks are added and taken at its end: a cell across the whole
 * main grid stays across it, a cell wholly in a track that goes is removed, and the tracks after the main grid keep
 * their cells.
 */
export const setMainCount = (template: Template, axis: TemplateAxis, count: number): Template => {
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

const withTracks = (template: Template, axis: TemplateAxis, tracks: readonly TemplateTrack[]): Template =>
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
  axis: TemplateAxis,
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
  axis: TemplateAxis,
  indexes: readonly number[],
  grid = REM_SIZE,
): Template =>
  withTracks(
    template,
    axis,
    evenOutTracks(template[axis], axisLength(template, axis), indexes, { grid, shareable: isMain }),
  );

/** Whether a cell may stand at `placement`: inside the page and over no other cell but the one named by `except`. */
export const cellFits = (template: Template, placement: Placement, except?: string): boolean =>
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
  placement: Placement,
  name?: string,
): { template: Template; id?: string } => {
  if (!cellFits(template, placement)) {
    return { template };
  }
  const id = nextCellId(template);
  const { col, row, colSpan, rowSpan } = placement;
  const named = name === undefined ? '' : toCellName(name);
  const cell: TemplateCell = { id, ...(named.length > 0 && { name: named }), col, row, colSpan, rowSpan };
  return { template: { ...template, cells: [...template.cells, cell] }, id };
};

/** The cell `id` moved or resized to `placement`; unchanged where it may not stand. */
export const placeTemplateCell = (template: Template, id: string, placement: Placement): Template => {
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

/** What a cell is for: what it states, else a header or a footer when it is wholly in such rows, else the body. */
export const templateCellRole = (
  template: Template,
  cell: Placement & { role?: TemplateCellRole },
): TemplateCellRole => {
  if (cell.role) {
    return cell.role;
  }
  const rows = template.rows.slice(cell.row, cell.row + cell.rowSpan);
  if (rows.length > 0 && rows.every((row) => row.role === 'header')) {
    return 'header';
  }
  return rows.length > 0 && rows.every((row) => row.role === 'footer') ? 'footer' : 'body';
};

/** What a cell is filled by: its name where it has one, else its id. */
export const templateCellKey = (cell: Pick<TemplateCell, 'id' | 'name'>): string => cell.name ?? cell.id;

/** Text as a cell may be named: lower case, words joined by hyphens, nothing a marker could not carry. */
export const toCellName = (text: string): string =>
  text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * The cell `id` named `text`, as a name may be written; unnamed for no text, and unchanged where the name is
 * another cell's name or id, which that cell goes by once it has no name.
 */
export const renameTemplateCell = (template: Template, id: string, text: string): Template => {
  const name = toCellName(text);
  const taken = template.cells.some((cell) => cell.id !== id && (cell.id === name || cell.name === name));
  return taken ? template : setTemplateCellProperties(template, [id], { name: name.length > 0 ? name : undefined });
};

/** The sizes a gutter, a header row and a footer row are given when one is added, in `rem`. */
export const DEFAULT_TEMPLATE_EDGES = { left: 10, right: 10, header: 15, footer: 8 } as const;

export type TemplateCellProperties = Partial<Pick<TemplateCell, 'name' | 'role' | 'align' | 'justify' | 'classNames'>>;

/** The cells named by `ids` with `properties` set; a property given as `undefined` is taken off the cell. */
export const setTemplateCellProperties = (
  template: Template,
  ids: readonly string[],
  properties: { [Key in keyof TemplateCellProperties]: TemplateCellProperties[Key] | undefined },
): Template => {
  const keys = TEMPLATE_CELL_PROPERTIES.filter((key) => key in properties);
  const changes = (cell: TemplateCell) => keys.some((key) => cell[key] !== properties[key]);
  if (!template.cells.some((cell) => ids.includes(cell.id) && changes(cell))) {
    return template;
  }
  return {
    ...template,
    cells: template.cells.map((cell) => {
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

const TEMPLATE_CELL_PROPERTIES = ['name', 'role', 'align', 'justify', 'classNames'] as const;

/** The page at another size. Tracks in `rem` keep their sizes and the shares take what is left, so the lines move. */
export const setTemplateSize = (template: Template, size: { width?: number; height?: number }): Template => {
  const width = size.width !== undefined && size.width > 0 ? size.width : template.width;
  const height = size.height !== undefined && size.height > 0 ? size.height : template.height;
  return width === template.width && height === template.height ? template : { ...template, width, height };
};

/** Which edge of the page a track stands at: before the main grid or after it, on an axis. */
export type TemplateEdge = 'left' | 'right' | 'header' | 'footer';

const edgeOf = (edge: TemplateEdge): { axis: TemplateAxis; before: boolean; role: TemplateTrackRole } => {
  switch (edge) {
    case 'left':
      return { axis: 'cols', before: true, role: 'gutter' };
    case 'right':
      return { axis: 'cols', before: false, role: 'gutter' };
    case 'header':
      return { axis: 'rows', before: true, role: 'header' };
    case 'footer':
      return { axis: 'rows', before: false, role: 'footer' };
  }
};

/** Whether the page has a track at `edge`: a gutter beside the main grid, a header row above it or a footer below. */
export const hasTemplateEdge = (template: Template, edge: TemplateEdge): boolean => {
  const { axis, before } = edgeOf(edge);
  const tracks = template[axis];
  return (before ? tracks[0] : tracks[tracks.length - 1])?.role !== undefined && tracks.length > 0;
};

/**
 * The page with a track `size` rem at `edge`, or with that track taken away when `size` is `0`. Cells keep the tracks
 * they stand on: one wholly in a track that goes is removed, and one reaching into it loses that track.
 */
export const setTemplateEdge = (template: Template, edge: TemplateEdge, size: number): Template => {
  const { axis, before, role } = edgeOf(edge);
  const tracks = template[axis];
  const present = hasTemplateEdge(template, edge);
  if (size > 0 === present) {
    const at = before ? 0 : tracks.length - 1;
    return present && tracks[at].value !== size
      ? {
          ...template,
          [axis]: tracks.map((track, index) => (index === at ? { ...track, unit: 'rem', value: size } : track)),
        }
      : template;
  }
  if (size > 0) {
    const added: TemplateTrack = { unit: 'rem', value: size, role };
    return {
      ...template,
      [axis]: before ? [added, ...tracks] : [...tracks, added],
      cells: before
        ? template.cells.map((cell) =>
            along(cell, axis, start(cell, axis) + 1, start(cell, axis) + 1 + span(cell, axis)),
          )
        : template.cells,
    };
  }
  const gone = before ? 0 : tracks.length - 1;
  return {
    ...template,
    [axis]: tracks.filter((_, index) => index !== gone),
    cells: template.cells.flatMap((cell) => {
      const from = start(cell, axis);
      const to = from + span(cell, axis);
      const [nextFrom, nextTo] = before ? [Math.max(from - 1, 0), to - 1] : [from, Math.min(to, gone)];
      return nextTo > nextFrom ? [along(cell, axis, nextFrom, nextTo)] : [];
    }),
  };
};

/**
 * A template read from data that may not be one: `undefined` where it does not decode or has no tracks; a cell that
 * leaves the tracks, lies over an earlier cell or repeats an id is dropped, so what is drawn never overlaps, and a
 * name another cell goes by is taken off, so content keyed by a name has one cell to go to.
 */
export const normalizeTemplate = (value: unknown): Template | undefined => {
  if (!Schema.is(Template)(value) || value.cols.length === 0 || value.rows.length === 0) {
    return undefined;
  }
  const template = value;
  const kept = template.cells.reduce<TemplateCell[]>((cells, cell) => {
    if (cells.some((other) => other.id === cell.id) || !cellFits({ ...template, cells }, cell)) {
      return cells;
    }
    const { name, ...unnamed } = cell;
    const taken =
      name !== undefined &&
      (cells.some((other) => other.name === name) ||
        template.cells.some((other) => other !== cell && other.id === name));
    return [...cells, taken ? unnamed : cell];
  }, []);
  const same = kept.length === template.cells.length && kept.every((cell, index) => cell === template.cells[index]);
  return same ? template : { ...template, cells: kept };
};
