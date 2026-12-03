//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import {
  Grid,
  type GridAxis,
  type GridCell,
  type GridClasses,
  type GridPath,
  type GridTrack,
  type Placement,
  REM_SIZE,
  evenGridTracks,
  gridCellKey,
  gridToHtml,
  gridToTailwind,
  insertGridTrack,
  normalizeGrid,
  removeGridTrack,
} from '@dxos/react-ui-grid-layout/model';

/** What a track is for when it is not one of the main grid's: the page's margins, and the rows above and below. */
export const TemplateTrackRole = Schema.Literals(['header', 'footer', 'gutter']);
export type TemplateTrackRole = Schema.Schema.Type<typeof TemplateTrackRole>;

/** What a cell's content is, which decides the size of its text: the page's body, or a line above or below it. */
export const TemplateCellRole = Schema.Literals(['body', 'header', 'footer']);
export type TemplateCellRole = Schema.Schema.Type<typeof TemplateCellRole>;

export const isTemplateCellRole = Schema.is(TemplateCellRole);

/** How far apart the lines are that a dragged guide is put on, in `rem`, where a template does not say. */
export const DEFAULT_TEMPLATE_UNIT = 1;

/**
 * A page layout: the page's own grid, whose cells may hold grids of their own, and the size of the canvas it divides.
 * A `rem` is 16 pixels of that canvas, and no track is sized to fit, since a template's cells hold nothing to measure.
 */
export const Template = Schema.Struct({
  ...Grid.fields,
  name: Schema.optional(Schema.String),
  /** The size of the page's canvas, in pixels. */
  width: Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0))),
  height: Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0))),
  /** How far apart the lines are that a dragged guide is put on, in `rem`; one where not stated. */
  unit: Schema.optional(Schema.Number.pipe(Schema.check(Schema.isGreaterThan(0)))),
});
export type Template = Schema.Schema.Type<typeof Template>;

export const isTemplate = Schema.is(Template);

/** The size of a page when none is stated: a slide's canvas, 16:9. */
export const DEFAULT_TEMPLATE_SIZE = { width: 2560, height: 1440 } as const;

/** How many pixels of the page's canvas a `rem` is: what CSS makes it on a slide, whose canvas is scaled as a whole. */
export const TEMPLATE_REM_SIZE = REM_SIZE;

/** The sizes a gutter, a header row and a footer row are given when one is added, in `rem`. */
export const DEFAULT_TEMPLATE_EDGES = { left: 10, right: 10, header: 15, footer: 8 } as const;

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

const edgeTrack = (role: TemplateTrackRole, size: number): GridTrack[] =>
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
  cols: [...edgeTrack('gutter', gutter), ...evenGridTracks(Math.max(cols, 1)), ...edgeTrack('gutter', gutter)],
  rows: [...edgeTrack('header', header), ...evenGridTracks(Math.max(rows, 1)), ...edgeTrack('footer', footer)],
  cells: [],
});

/** What a cell is for: what it states, else a header or a footer when it is wholly in such rows, else the body. */
export const templateCellRole = (
  template: Pick<Grid, 'rows'>,
  cell: Placement & { role?: string | undefined },
): TemplateCellRole => {
  if (isTemplateCellRole(cell.role)) {
    return cell.role;
  }
  const rows = template.rows.slice(cell.row, cell.row + cell.rowSpan);
  if (rows.length > 0 && rows.every((row) => row.role === 'header')) {
    return 'header';
  }
  return rows.length > 0 && rows.every((row) => row.role === 'footer') ? 'footer' : 'body';
};

/** The page at another size. Tracks in `rem` keep their sizes and the shares take what is left, so the lines move. */
export const setTemplateSize = (template: Template, size: { width?: number; height?: number }): Template => {
  const width = size.width !== undefined && size.width > 0 ? size.width : template.width;
  const height = size.height !== undefined && size.height > 0 ? size.height : template.height;
  return width === template.width && height === template.height ? template : { ...template, width, height };
};

/** The page with guides put on lines `unit` rem apart; the unit is not stated where it is the usual one. */
export const setTemplateUnit = (template: Template, unit: number): Template => {
  if (!(unit > 0) || unit === (template.unit ?? DEFAULT_TEMPLATE_UNIT)) {
    return template;
  }
  const { unit: _, ...rest } = template;
  return unit === DEFAULT_TEMPLATE_UNIT ? rest : { ...rest, unit };
};

/** Which edge of the page a track stands at: before the main grid or after it, on an axis. */
export type TemplateEdge = 'left' | 'right' | 'header' | 'footer';

const edgeOf = (edge: TemplateEdge): { axis: GridAxis; before: boolean; role: TemplateTrackRole } => {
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
export const hasTemplateEdge = (template: Pick<Grid, GridAxis>, edge: TemplateEdge): boolean => {
  const { axis, before } = edgeOf(edge);
  const tracks = template[axis];
  return (before ? tracks[0] : tracks[tracks.length - 1])?.role !== undefined && tracks.length > 0;
};

/**
 * The page with a track `size` rem at `edge`, or with that track taken away when `size` is `0`. Cells keep the tracks
 * they stand on: one wholly in a track that goes is removed, and one reaching into it loses that track.
 */
export const setTemplateEdge = <T extends Grid>(template: T, edge: TemplateEdge, size: number): Grid & T => {
  const { axis, before, role } = edgeOf(edge);
  const tracks = template[axis];
  const present = hasTemplateEdge(template, edge);
  const at = before ? 0 : tracks.length - 1;
  if (size > 0 === present) {
    return present && tracks[at].value !== size
      ? {
          ...template,
          [axis]: tracks.map((track, index) => (index === at ? { ...track, unit: 'rem', value: size } : track)),
        }
      : template;
  }
  return size > 0
    ? insertGridTrack(template, axis, before ? 0 : tracks.length, { unit: 'rem', value: size, role })
    : removeGridTrack(template, axis, at);
};

/**
 * A template read from data that may not be one: `undefined` where it does not decode or has no tracks; a cell that
 * could not stand is dropped and a key two cells go by is left to the first, as `normalizeGrid` reads any grid.
 */
export const normalizeTemplate = (value: unknown): Template | undefined =>
  isTemplate(value) ? normalizeGrid(value) : undefined;

/** A cell with no grid of its own: a box a slide fills. */
export type TemplateRegion = {
  cell: GridCell;
  /** The grid the cell stands in. */
  path: GridPath;
  /** What the cell is for: what it or its rows say, else what the cell around its grid is for. */
  role: TemplateCellRole;
};

const inReadingOrder = (cells: readonly GridCell[]): GridCell[] =>
  cells.toSorted((a, b) => a.row - b.row || a.col - b.col);

const regionsOf = (grid: Grid, path: GridPath, inherited: TemplateCellRole | undefined): TemplateRegion[] =>
  inReadingOrder(grid.cells).flatMap((cell) => {
    const own = templateCellRole(grid, cell);
    const role = cell.role === undefined && own === 'body' ? (inherited ?? own) : own;
    return cell.grid ? regionsOf(cell.grid, [...path, cell.id], role) : [{ cell, path, role }];
  });

/** The regions of the whole tree in the order they are read: a cell that holds a grid gives its place to its regions. */
export const templateRegions = (template: Grid): TemplateRegion[] => regionsOf(template, [], undefined);

/** What each region is filled by, in reading order. */
export const templateRegionKeys = (template: Grid): string[] =>
  templateRegions(template).map(({ cell }) => gridCellKey(cell));

/** A template as Tailwind classes that keep the page's shape. */
export const templateToTailwind = (template: Template): GridClasses => gridToTailwind(template, { aspect: template });

/** The template as markup, each region named by `data-region`. */
export const templateToHtml = (template: Template): string =>
  gridToHtml(template, { aspect: template, attribute: 'data-region' });
