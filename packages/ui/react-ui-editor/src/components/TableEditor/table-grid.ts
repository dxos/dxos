//
// Copyright 2026 DXOS.org
//

import { type Grid, type GridCellAlign } from '@dxos/react-ui-grid-layout/model';
import { type MarkdownTable, type TableAlign } from '@dxos/ui-editor';

/** A place in a table: the row, the header being row 0, and the column. */
export type TablePosition = { row: number; col: number };

const CELL_ID = /^r(\d+)c(\d+)$/;

/** The id of the grid cell that draws a table cell: its place, so the same place keeps the same id across edits. */
export const tableCellId = ({ row, col }: TablePosition): string => `r${row}c${col}`;

/** The place a grid cell's id names; none for an id that is no table cell's. */
export const tableCellPosition = (id: string): TablePosition | undefined => {
  const match = CELL_ID.exec(id);
  return match ? { row: Number(match[1]), col: Number(match[2]) } : undefined;
};

const JUSTIFY: Record<TableAlign, GridCellAlign> = { left: 'start', center: 'center', right: 'end' };

/** The role of the grid cells that draw a table's header. */
export const TABLE_HEADER_ROLE = 'header';

/**
 * The grid that draws a table: a column as wide as what it holds for each column, a row for the header and for each
 * row under it, and one cell on every crossing, set across its column as the column is aligned. The grid holds the
 * table's shape and never its text, so a grid cannot say anything a table's markdown cannot.
 */
export const tableToGrid = ({ header, align, rows }: MarkdownTable): Grid => ({
  cols: header.map(() => ({ unit: 'auto', value: 1 })),
  rows: [header, ...rows].map(() => ({ unit: 'auto', value: 1 })),
  cells: [header, ...rows].flatMap((_, row) =>
    header.map((_, col) => {
      const justify = align[col];
      return {
        id: tableCellId({ row, col }),
        col,
        row,
        colSpan: 1,
        rowSpan: 1,
        ...(row === 0 ? { role: TABLE_HEADER_ROLE } : {}),
        ...(justify ? { justify: JUSTIFY[justify] } : {}),
      };
    }),
  ),
});

/** What of a table its grid depends on, so the grid is the same one for as long as only text changes. */
export const tableShape = ({ header, align, rows }: MarkdownTable): string =>
  [header.length, rows.length, ...align.map((value) => value ?? '')].join(' ');
