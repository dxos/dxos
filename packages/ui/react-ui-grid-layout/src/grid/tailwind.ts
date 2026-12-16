//
// Copyright 2026 DXOS.org
//

import { type Grid, type GridCell, type GridCellAlign, type GridTrack } from './grid.ts';

/** The classes that lay a grid out with CSS grid: the container's, and each cell's by its id. */
export type GridClasses = {
  container: string;
  cells: GridCellClasses[];
};

/** A cell's classes, and those of the grid it holds where it holds one. */
export type GridCellClasses = { id: string; name?: string; classNames: string; grid?: GridClasses };

/** A share with a floor of zero, as Tailwind's own `grid-cols-3` writes one, so content cannot widen its track. */
const trackValue = ({ unit, value }: GridTrack): string => {
  switch (unit) {
    case 'fr':
      return `minmax(0,${value}fr)`;
    case 'auto':
      return 'auto';
    case 'rem':
    case 'px':
      return `${value}${unit}`;
  }
};

const isEven = (tracks: readonly GridTrack[]): boolean =>
  tracks.every((track) => track.unit === 'fr' && track.value === 1);

/** `grid-cols-3` for even shares, else the tracks spelled out as an arbitrary value. */
const tracksClass = (prefix: 'grid-cols' | 'grid-rows', tracks: readonly GridTrack[]): string =>
  isEven(tracks) ? `${prefix}-${tracks.length}` : `${prefix}-[${tracks.map(trackValue).join('_')}]`;

const ALIGN: Record<GridCellAlign, string> = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
};

const JUSTIFY: Record<GridCellAlign, string> = {
  start: 'items-start text-start',
  center: 'items-center text-center',
  end: 'items-end text-end',
};

const spanClass = (prefix: 'col' | 'row', start: number, span: number): string[] => [
  `${prefix}-start-${start + 1}`,
  ...(span > 1 ? [`${prefix}-span-${span}`] : []),
];

/** A cell's classes: where it stands, how its content is placed, and the classes it states. */
export const gridCellClasses = (cell: GridCell): string =>
  [
    ...spanClass('col', cell.col, cell.colSpan),
    ...spanClass('row', cell.row, cell.rowSpan),
    'flex flex-col min-w-0 min-h-0',
    ...(cell.align ? [ALIGN[cell.align]] : []),
    ...(cell.justify ? [JUSTIFY[cell.justify]] : []),
    ...(cell.classNames ? [cell.classNames] : []),
  ].join(' ');

const gridClasses = (grid: Grid, size: string): GridClasses => ({
  container: ['grid', tracksClass('grid-cols', grid.cols), tracksClass('grid-rows', grid.rows), size].join(' '),
  cells: grid.cells.map((cell) => ({
    id: cell.id,
    ...(cell.name !== undefined && { name: cell.name }),
    classNames: gridCellClasses(cell),
    // A grid in a cell fills it, so its tracks divide the cell and nothing else sizes them.
    ...(cell.grid && { grid: gridClasses(cell.grid, 'size-full') }),
  })),
});

export type GridExportOptions = {
  /** The shape the outermost grid keeps, as a width and a height; it fills what holds it where none is given. */
  aspect?: { width: number; height: number };
  /** The attribute a cell that holds content is named by. */
  attribute?: string;
};

/**
 * A grid as Tailwind classes, a grid in a cell under that cell. The names are made here, at run time, so a
 * stylesheet only holds them when this output is written into a source file; to draw a grid in a running app use
 * `GridView`. A `rem` is the document's.
 */
export const gridToTailwind = (grid: Grid, { aspect }: GridExportOptions = {}): GridClasses =>
  gridClasses(grid, aspect ? `aspect-[${aspect.width}/${aspect.height}]` : 'size-full');

const escapeAttribute = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

const gridHtml = (grid: Grid, classes: GridClasses, attribute: string, indent: string): string[] => {
  const order = grid.cells
    .toSorted((a, b) => a.row - b.row || a.col - b.col)
    .flatMap((cell) => {
      const found = classes.cells.find((other) => other.id === cell.id);
      return found ? [{ cell, found }] : [];
    });
  return [
    `${indent}<div class="${escapeAttribute(classes.container)}">`,
    ...order.flatMap(({ cell, found }) =>
      cell.grid && found.grid
        ? [
            `${indent}  <div class="${escapeAttribute(found.classNames)}">`,
            ...gridHtml(cell.grid, found.grid, attribute, `${indent}    `),
            `${indent}  </div>`,
          ]
        : [
            `${indent}  <div ${attribute}="${escapeAttribute(found.name ?? found.id)}" class="${escapeAttribute(found.classNames)}"></div>`,
          ],
    ),
    `${indent}</div>`,
  ];
};

/**
 * The grid as markup: a grid container and one element for each cell, in reading order. A cell that holds content is
 * named by `attribute`; a cell that holds a grid holds that grid's container.
 */
export const gridToHtml = (grid: Grid, options: GridExportOptions = {}): string =>
  gridHtml(grid, gridToTailwind(grid, options), options.attribute ?? 'data-cell', '').join('\n');
